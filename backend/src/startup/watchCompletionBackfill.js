import mongoose from 'mongoose';
import Lesson from '../modules/lessons/lesson.model.js';
import { LessonProgress } from '../modules/analytics/progress.model.js';
import { refreshCourseProgress } from '../modules/analytics/progressTracking.js';
import InstructorEarning from '../modules/finance/instructorEarning.model.js';
import { WIN_STATUSES } from '../modules/finance/shares.service.js';
import { evaluateEligibilityForUserCourse } from '../modules/finance/eligibility.service.js';
import { COMPLETION_THRESHOLD_BPS, FULL_BPS } from '../modules/finance/finance.money.js';

const toId = (value) => (value?._id || value)?.toString();

// Content used to count as completed only once its quiz was also passed, so members who watched
// enough never completed anything and creators were never credited. Watching alone now completes
// content. This brings stored progress in line and credits the wins it unlocks, dated when the
// member actually crossed the chapter threshold. Idempotent: safe on every boot.
export const backfillWatchCompletion = async () => {
  // 1. Content watched past its required share but never marked completed.
  const pending = await LessonProgress.find({ isQualified: { $ne: true }, watchPercentage: { $gt: 0 } })
    .select('lesson course user watchPercentage lastWatchedAt updatedAt')
    .lean();
  const lessons = await Lesson.find({ _id: { $in: pending.map((entry) => entry.lesson) } })
    .select('minimumWatchPercentage')
    .lean();
  const minimumByLesson = new Map(lessons.map((lesson) => [toId(lesson._id), lesson.minimumWatchPercentage ?? 80]));

  const touched = new Map();
  let completedContent = 0;
  for (const entry of pending) {
    const minimum = minimumByLesson.get(toId(entry.lesson));
    if (minimum === undefined || entry.watchPercentage < minimum) continue;
    await LessonProgress.updateOne(
      { _id: entry._id, isQualified: { $ne: true } },
      { $set: { isQualified: true, completedAt: entry.lastWatchedAt || entry.updatedAt || new Date() } },
    );
    completedContent += 1;
    touched.set(`${toId(entry.user)}:${toId(entry.course)}`, { user: entry.user, course: entry.course });
  }
  for (const { user, course } of touched.values()) await refreshCourseProgress(user, course);

  // 2. Member/chapter pairs with completed content but no creator win yet.
  const pairs = await LessonProgress.aggregate([
    { $match: { isQualified: true } },
    { $group: { _id: { user: '$user', course: '$course' } } },
  ]);
  let creditedWins = 0;
  for (const { _id: { user, course } } of pairs) {
    if (await InstructorEarning.exists({ user, course, status: { $in: WIN_STATUSES } })) continue;

    const published = await Lesson.find({ course, isPublished: true }).select('_id').lean();
    if (published.length === 0) continue;
    const completions = await LessonProgress.find({
      user, course, isQualified: true, lesson: { $in: published.map((lesson) => lesson._id) },
    }).select('completedAt updatedAt').lean();
    const needed = Math.ceil((published.length * COMPLETION_THRESHOLD_BPS) / FULL_BPS);
    if (completions.length < needed) continue;

    // The moment the member crossed the threshold: when their `needed`-th content was completed.
    const dates = completions
      .map((entry) => new Date(entry.completedAt || entry.updatedAt).getTime())
      .sort((a, b) => a - b);
    const completedAt = new Date(dates[needed - 1]);
    const result = await evaluateEligibilityForUserCourse(
      new mongoose.Types.ObjectId(toId(user)),
      new mongoose.Types.ObjectId(toId(course)),
      { completedAt },
    );
    if (result?.flipped) creditedWins += 1;
  }

  return { completedContent, creditedWins };
};
