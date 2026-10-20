import assert from 'node:assert/strict';
import test from 'node:test';
import request from 'supertest';
import { CourseProgress, LessonProgress } from '../src/modules/analytics/progress.model.js';

import {
  authHeader,
  createCourse,
  createLesson,
  createQuiz,
  createSubscription,
  createSubscriptionPackage,
  createUser,
  setupIntegrationSuite
} from './helpers/integration.js';

const suite = setupIntegrationSuite();

const activeWindow = () => ({
  status: 'active',
  startDate: new Date(Date.now() - 60 * 60 * 1000),
  endDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
});

const createChapterWithLessons = async (overrides = {}) => {
  const instructor = await createUser({ role: 'instructor' });
  const course = await createCourse({
    instructorId: instructor.user._id,
    isPublished: true,
    title: 'Preview Chapter',
    ...overrides,
  });

  // A draft at the top of the roadmap must not become the free preview.
  await createLesson({ course: course._id, title: 'Draft Intro', order: 1, isPublished: false });
  const previewLesson = await createLesson({
    course: course._id,
    title: 'Free Lesson',
    order: 2,
    isPublished: true,
    vimeoVideoId: '1186554397',
  });
  const lockedLesson = await createLesson({
    course: course._id,
    title: 'Locked Lesson',
    order: 3,
    isPublished: true,
    vimeoVideoId: '1186554398',
  });

  return { instructor, course, previewLesson, lockedLesson };
};

test('signed-in members without a subscription can watch only the first published content', async () => {
  const { course, previewLesson, lockedLesson } = await createChapterWithLessons();
  const member = await createUser({ role: 'student' });
  await createQuiz({ lesson: previewLesson._id });

  const lessonResponse = await request(suite.app)
    .get(`/api/lessons/${previewLesson._id}`)
    .set(authHeader(member.token));
  assert.equal(lessonResponse.status, 200);
  assert.equal(lessonResponse.body.access.mode, 'free_preview');
  assert.equal(lessonResponse.body.access.lockReason, 'subscription_required');
  assert.equal(lessonResponse.body.progress, null);

  const embedResponse = await request(suite.app)
    .get(`/api/video/embed/${previewLesson._id}`)
    .set(authHeader(member.token));
  assert.equal(embedResponse.status, 200);
  assert.equal(embedResponse.body.vimeoVideoId, '1186554397');

  const tokenResponse = await request(suite.app)
    .get(`/api/lessons/${previewLesson._id}/video-token`)
    .set(authHeader(member.token));
  assert.equal(tokenResponse.status, 200);

  const quizResponse = await request(suite.app)
    .get(`/api/quizzes/lesson/${previewLesson._id}`)
    .set(authHeader(member.token));
  assert.equal(quizResponse.status, 403);

  const fileResponse = await request(suite.app)
    .get(`/api/lessons/${previewLesson._id}/file`)
    .set(authHeader(member.token));
  assert.equal(fileResponse.status, 403);
  assert.equal(fileResponse.body.code, 'subscription_required');

  const lockedResponse = await request(suite.app)
    .get(`/api/lessons/${lockedLesson._id}`)
    .set(authHeader(member.token));
  assert.equal(lockedResponse.status, 403);
  assert.equal(lockedResponse.body.code, 'subscription_required');
  assert.equal(lockedResponse.body.freePreviewLessonId, previewLesson._id.toString());
  assert.equal(lockedResponse.body.course._id, course._id.toString());
  assert.equal(lockedResponse.body.course.title, 'Preview Chapter');

  const lockedEmbedResponse = await request(suite.app)
    .get(`/api/video/embed/${lockedLesson._id}`)
    .set(authHeader(member.token));
  assert.equal(lockedEmbedResponse.status, 403);
  assert.equal(lockedEmbedResponse.body.code, 'subscription_required');
});

test('guests must sign in before watching the free preview', async () => {
  const { previewLesson } = await createChapterWithLessons();

  const lessonResponse = await request(suite.app).get(`/api/lessons/${previewLesson._id}`);
  assert.equal(lessonResponse.status, 401);

  const embedResponse = await request(suite.app).get(`/api/video/embed/${previewLesson._id}`);
  assert.equal(embedResponse.status, 401);
});

test('free preview watches never create progress or count toward creator analytics', async () => {
  const { previewLesson } = await createChapterWithLessons();
  const member = await createUser({ role: 'student' });

  const progressResponse = await request(suite.app)
    .post(`/api/lessons/${previewLesson._id}/progress`)
    .set(authHeader(member.token))
    .send({ watchPercentage: 95 });
  assert.equal(progressResponse.status, 200);
  assert.equal(progressResponse.body.trackingDisabled, true);
  assert.equal(progressResponse.body.watchPercentage, 0);

  assert.equal(await LessonProgress.countDocuments({ user: member.user._id }), 0);
  assert.equal(await CourseProgress.countDocuments({ user: member.user._id }), 0);
});

test('subscribers who are not enrolled preview untracked and get an enrollment lock on later content', async () => {
  const { course, previewLesson, lockedLesson } = await createChapterWithLessons();
  const member = await createUser({ role: 'student' });
  const packageRecord = await createSubscriptionPackage({ courses: [course._id] });
  await createSubscription({ user: member.user._id, package: packageRecord._id, ...activeWindow() });

  const previewResponse = await request(suite.app)
    .post(`/api/lessons/${previewLesson._id}/progress`)
    .set(authHeader(member.token))
    .send({ watchPercentage: 60 });
  assert.equal(previewResponse.status, 200);
  assert.equal(previewResponse.body.trackingDisabled, true);
  assert.equal(await LessonProgress.countDocuments({ user: member.user._id }), 0);

  const lockedResponse = await request(suite.app)
    .get(`/api/lessons/${lockedLesson._id}`)
    .set(authHeader(member.token));
  assert.equal(lockedResponse.status, 403);
  assert.equal(lockedResponse.body.code, 'enrollment_required');
});

test('subscribers on a plan without the chapter get an upgrade lock', async () => {
  const { lockedLesson } = await createChapterWithLessons();
  const otherCourse = await createCourse({ isPublished: true, title: 'Other Chapter' });
  const member = await createUser({ role: 'student' });
  const packageRecord = await createSubscriptionPackage({ courses: [otherCourse._id] });
  await createSubscription({ user: member.user._id, package: packageRecord._id, ...activeWindow() });

  const lockedResponse = await request(suite.app)
    .get(`/api/lessons/${lockedLesson._id}`)
    .set(authHeader(member.token));
  assert.equal(lockedResponse.status, 403);
  assert.equal(lockedResponse.body.code, 'plan_upgrade_required');
});

test('enrolled subscribers keep full tracked access to the preview content', async () => {
  const member = await createUser({ role: 'student' });
  const { course, previewLesson, lockedLesson } = await createChapterWithLessons({
    enrolledStudents: [member.user._id],
  });
  const packageRecord = await createSubscriptionPackage({ courses: [course._id] });
  await createSubscription({ user: member.user._id, package: packageRecord._id, ...activeWindow() });

  const previewResponse = await request(suite.app)
    .get(`/api/lessons/${previewLesson._id}`)
    .set(authHeader(member.token));
  assert.equal(previewResponse.status, 200);
  assert.equal(previewResponse.body.access.mode, 'member');

  const progressResponse = await request(suite.app)
    .post(`/api/lessons/${previewLesson._id}/progress`)
    .set(authHeader(member.token))
    .send({ watchPercentage: 50 });
  assert.equal(progressResponse.status, 200);
  assert.equal(progressResponse.body.watchPercentage, 50);
  assert.equal(await LessonProgress.countDocuments({ user: member.user._id }), 1);

  const lockedResponse = await request(suite.app)
    .get(`/api/lessons/${lockedLesson._id}`)
    .set(authHeader(member.token));
  assert.equal(lockedResponse.status, 200);
});

test('chapter roadmap and details expose the free preview and the tiers that unlock the chapter', async () => {
  const { course, previewLesson } = await createChapterWithLessons();
  const directPackage = await createSubscriptionPackage({ name: 'Direct', courses: [course._id] });
  const higherTier = await createSubscriptionPackage({
    name: 'Higher',
    courses: [],
    includedPackages: [directPackage._id],
  });
  const unrelated = await createSubscriptionPackage({ name: 'Unrelated', courses: [] });

  const lessonsResponse = await request(suite.app).get(`/api/lessons/course/${course._id}`);
  assert.equal(lessonsResponse.status, 200);
  assert.deepEqual(
    lessonsResponse.body.map((lesson) => [lesson.title, lesson.isFreePreview]),
    [['Free Lesson', true], ['Locked Lesson', false]]
  );

  const courseResponse = await request(suite.app).get(`/api/courses/${course._id}`);
  assert.equal(courseResponse.status, 200);
  assert.equal(courseResponse.body.freePreviewLessonId, previewLesson._id.toString());
  assert.deepEqual(
    [...courseResponse.body.unlockingPackageIds].sort(),
    [directPackage._id.toString(), higherTier._id.toString()].sort()
  );
  assert.ok(!courseResponse.body.unlockingPackageIds.includes(unrelated._id.toString()));
});
