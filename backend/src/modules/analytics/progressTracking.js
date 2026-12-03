import { getSubscriptionAccessContext } from '../subscriptions/subscriptions.service.js';
import { LessonProgress, CourseProgress } from './progress.model.js';

const TRACKABLE_MEMBER_ROLE = 'student';

export const getProgressTrackingContext = async (userId, userRole = null, courseId = null) => {
  if (!userId || userRole !== TRACKABLE_MEMBER_ROLE) {
    return {
      shouldTrack: false,
      reason: 'Only subscribed members generate watch analytics.',
      accessContext: null,
    };
  }

  const accessContext = await getSubscriptionAccessContext(userId, courseId);

  if (!accessContext.hasActiveSubscription) {
    return {
      shouldTrack: false,
      reason: 'Only subscribed members generate watch analytics.',
      accessContext,
    };
  }

  if (courseId && !accessContext.hasCourseAccess) {
    return {
      shouldTrack: false,
      reason: 'Only subscribed members assigned to this chapter generate watch analytics.',
      accessContext,
    };
  }

  return {
    shouldTrack: true,
    reason: null,
    accessContext,
  };
};

export const buildUntrackedLessonProgress = ({
  userId,
  lessonId,
  courseId,
  quizPassed = false,
  quizScore = 0,
  quizAttempts = 0,
  reason = 'Watch analytics are disabled for this viewer.',
}) => ({
  user: userId,
  lesson: lessonId,
  course: courseId,
  watchPercentage: 0,
  quizPassed,
  quizScore,
  quizAttempts,
  isQualified: false,
  completedAt: null,
  lastWatchedAt: null,
  trackingDisabled: true,
  trackingDisabledReason: reason,
});

// Recount a member's completed content in one chapter and store it on their chapter progress.
export const refreshCourseProgress = async (userId, courseId) => {
  const courseProgress = await CourseProgress.findOne({ user: userId, course: courseId });
  if (!courseProgress) return null;

  const qualifiedLessons = await LessonProgress.countDocuments({
    user: userId,
    course: courseId,
    isQualified: true,
  });
  courseProgress.completedLessons = qualifiedLessons;
  courseProgress.progressPercentage = courseProgress.totalLessons > 0
    ? (qualifiedLessons / courseProgress.totalLessons) * 100
    : 0;
  if (courseProgress.totalLessons > 0 && qualifiedLessons >= courseProgress.totalLessons) {
    courseProgress.isCompleted = true;
    courseProgress.completedAt = courseProgress.completedAt || new Date();
  } else {
    courseProgress.isCompleted = false;
    courseProgress.completedAt = null;
  }
  await courseProgress.save();
  return courseProgress;
};
