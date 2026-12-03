import assert from 'node:assert/strict';
import test from 'node:test';
import request from 'supertest';

import AnalyticsEvent from '../src/modules/analytics/analyticsEvent.model.js';
import Payment from '../src/modules/payments/payment.model.js';
import mongoose from 'mongoose';
import InstructorEarning from '../src/modules/finance/instructorEarning.model.js';
import {
  authHeader,
  createCourse,
  createCourseProgress,
  createLesson,
  createLessonProgress,
  createSubscription,
  createSubscriptionPackage,
  createUser,
  setupIntegrationSuite
} from './helpers/integration.js';

const suite = setupIntegrationSuite();

const createApprovedPayment = async ({ userId, subscriptionId, amount, paymentReference }) => {
  return Payment.create({
    user: userId,
    subscription: subscriptionId,
    amount,
    paymentReference,
    proofFile: '/uploads/test-proof.pdf',
    status: 'approved'
  });
};

test('admin courses by instructor returns batched course analytics and revenue data', async () => {
  const admin = await createUser({ role: 'admin' });
  const instructorA = await createUser({ role: 'instructor', name: 'Instructor Alpha' });
  const instructorB = await createUser({ role: 'instructor', name: 'Instructor Beta' });
  const studentOne = await createUser({ role: 'student' });
  const studentTwo = await createUser({ role: 'student' });
  const studentThree = await createUser({ role: 'student' });
  const studentFour = await createUser({ role: 'student' });

  const courseA1 = await createCourse({
    instructorId: instructorA.user._id,
    title: 'Alpha Course One',
    enrolledStudents: [studentOne.user._id, studentTwo.user._id]
  });
  const courseA2 = await createCourse({
    instructorId: instructorA.user._id,
    title: 'Alpha Course Two',
    enrolledStudents: [studentTwo.user._id, studentThree.user._id]
  });
  await createCourse({
    instructorId: instructorB.user._id,
    title: 'Beta Course',
    enrolledStudents: [studentFour.user._id]
  });

  const lessonA1Video = await createLesson({
    course: courseA1._id,
    title: 'Alpha Video Lesson',
    order: 1,
    vimeoVideoId: '111111',
    isPublished: true
  });
  const lessonA1Pending = await createLesson({
    course: courseA1._id,
    title: 'Alpha Pending Lesson',
    order: 2,
    isPublished: true
  });
  const lessonA2 = await createLesson({
    course: courseA2._id,
    title: 'Alpha Course Two Lesson',
    order: 1,
    isPublished: true
  });

  await createLessonProgress({
    user: studentOne.user._id,
    lesson: lessonA1Video._id,
    course: courseA1._id,
    watchPercentage: 80,
    isQualified: true,
    quizPassed: true,
    completedAt: new Date('2026-03-12T10:00:00.000Z')
  });
  await createLessonProgress({
    user: studentTwo.user._id,
    lesson: lessonA1Pending._id,
    course: courseA1._id,
    watchPercentage: 40,
    isQualified: false,
    quizPassed: false,
    completedAt: null
  });
  await createLessonProgress({
    user: studentThree.user._id,
    lesson: lessonA2._id,
    course: courseA2._id,
    watchPercentage: 90,
    isQualified: true,
    quizPassed: true,
    completedAt: new Date('2026-02-10T09:00:00.000Z')
  });

  const packageRecord = await createSubscriptionPackage({
    price: 600,
    courses: [courseA1._id, courseA2._id]
  });
  const subscription = await createSubscription({
    user: studentOne.user._id,
    package: packageRecord._id,
    status: 'active'
  });
  await createApprovedPayment({
    userId: studentOne.user._id,
    subscriptionId: subscription._id,
    amount: 600,
    paymentReference: 'PAY-ADMIN-COURSES-001'
  });

  // One real earning on chapter two, one cancelled earning on chapter one that must not count.
  const earningBase = {
    instructor: instructorA.user._id, eligibilityAt: new Date(), chapterEntitlement: new mongoose.Types.ObjectId(),
  };
  await InstructorEarning.create({
    ...earningBase, user: studentThree.user._id, course: courseA2._id,
    financeTransaction: new mongoose.Types.ObjectId(), status: 'eligible', eligibleMinor: 9000,
  });
  await InstructorEarning.create({
    ...earningBase, user: studentOne.user._id, course: courseA1._id,
    financeTransaction: new mongoose.Types.ObjectId(), status: 'voided', eligibleMinor: 5000,
  });

  const response = await request(suite.app)
    .get('/api/analytics/admin/courses-by-instructor')
    .set(authHeader(admin.token));

  assert.equal(response.status, 200);
  assert.equal(response.body.length, 2);
  assert.equal(response.body[0].instructor._id, instructorA.user._id.toString());

  const alphaRow = response.body.find(
    (entry) => entry.instructor._id === instructorA.user._id.toString()
  );

  assert.ok(alphaRow);
  assert.equal(alphaRow.totalCourses, 2);
  assert.equal(alphaRow.totalStudents, 3);
  assert.equal(alphaRow.totalRevenue, 600);

  const alphaCourseOne = alphaRow.courses.find((course) => course._id === courseA1._id.toString());
  const alphaCourseTwo = alphaRow.courses.find((course) => course._id === courseA2._id.toString());

  assert.ok(alphaCourseOne);
  assert.ok(alphaCourseTwo);
  assert.equal(alphaCourseOne.lessonsCount, 2);
  assert.equal(alphaCourseOne.videosAssigned, 1);
  assert.equal(alphaCourseOne.videosPending, 1);
  assert.equal(alphaCourseOne.avgWatchPercentage, 60);
  assert.equal(alphaCourseOne.qualifiedViews, 1);
  assert.equal(alphaCourseOne.quizPassCount, 1);
  assert.equal(alphaCourseOne.estimatedRevenue, 300);
  assert.deepEqual(
    alphaCourseOne.lessons.map((lesson) => ({
      title: lesson.title,
      hasVideo: lesson.hasVideo
    })),
    [
      { title: 'Alpha Video Lesson', hasVideo: true },
      { title: 'Alpha Pending Lesson', hasVideo: false }
    ]
  );

  assert.equal(alphaCourseTwo.lessonsCount, 1);
  assert.equal(alphaCourseTwo.videosAssigned, 0);
  assert.equal(alphaCourseTwo.avgWatchPercentage, 90);
  assert.equal(alphaCourseTwo.qualifiedViews, 1);
  assert.equal(alphaCourseTwo.quizPassCount, 1);
  assert.equal(alphaCourseTwo.estimatedRevenue, 300);

  // Chapter completion is per enrolled member over the chapter's published content, not the
  // average watch of the items someone happened to open.
  assert.equal(alphaCourseOne.avgCompletionPercentage, 25); // 1/2 and 0/2
  assert.equal(alphaCourseOne.membersReachedThreshold, 0);
  assert.equal(alphaCourseTwo.avgCompletionPercentage, 50); // 0/1 and 1/1
  assert.equal(alphaCourseTwo.membersReachedThreshold, 1);
  // Creator earnings come from finance records; cancelled earnings do not count.
  assert.equal(alphaCourseOne.creatorEarnings, 0);
  assert.equal(alphaCourseTwo.creatorEarnings, 90);
  assert.equal(alphaRow.totalCreatorEarnings, 90);
});

test('admin instructor detail returns summary, lesson metadata, and monthly enrollments', async () => {
  const admin = await createUser({ role: 'admin' });
  const instructor = await createUser({ role: 'instructor', name: 'Detail Instructor' });
  const studentOne = await createUser({ role: 'student' });
  const studentTwo = await createUser({ role: 'student' });
  const studentThree = await createUser({ role: 'student' });

  const courseOne = await createCourse({
    instructorId: instructor.user._id,
    title: 'Detail Course One',
    isPublished: true,
    enrolledStudents: [studentOne.user._id, studentTwo.user._id]
  });
  const courseTwo = await createCourse({
    instructorId: instructor.user._id,
    title: 'Detail Course Two',
    isPublished: false,
    enrolledStudents: [studentTwo.user._id, studentThree.user._id]
  });

  const lessonOne = await createLesson({
    course: courseOne._id,
    title: 'Detail Intro',
    order: 1,
    vimeoVideoId: '222222',
    supportingFile: '/uploads/detail-intro.pdf',
    supportingFileName: 'detail-intro.pdf',
    isPublished: true
  });
  const lessonTwo = await createLesson({
    course: courseOne._id,
    title: 'Detail Workshop',
    order: 2,
    isPublished: true
  });
  const lessonThree = await createLesson({
    course: courseTwo._id,
    title: 'Detail Studio',
    order: 1,
    supportingFile: '/uploads/detail-studio.pdf',
    supportingFileName: 'detail-studio.pdf',
    isPublished: true
  });

  await createLessonProgress({
    user: studentOne.user._id,
    lesson: lessonOne._id,
    course: courseOne._id,
    watchPercentage: 100,
    isQualified: true,
    quizPassed: true,
    completedAt: new Date('2026-03-14T12:00:00.000Z')
  });
  await createLessonProgress({
    user: studentTwo.user._id,
    lesson: lessonTwo._id,
    course: courseOne._id,
    watchPercentage: 50,
    isQualified: false,
    quizPassed: false,
    completedAt: null
  });
  await createLessonProgress({
    user: studentThree.user._id,
    lesson: lessonThree._id,
    course: courseTwo._id,
    watchPercentage: 75,
    isQualified: true,
    quizPassed: false,
    completedAt: new Date('2026-02-15T08:00:00.000Z')
  });

  await createCourseProgress({
    user: studentOne.user._id,
    course: courseOne._id,
    completedLessons: 2,
    totalLessons: 2,
    progressPercentage: 100,
    isCompleted: true,
    startedAt: new Date('2026-03-01T00:00:00.000Z'),
    completedAt: new Date('2026-03-15T00:00:00.000Z')
  });
  await createCourseProgress({
    user: studentTwo.user._id,
    course: courseOne._id,
    completedLessons: 1,
    totalLessons: 2,
    progressPercentage: 50,
    isCompleted: false,
    startedAt: new Date('2026-03-20T00:00:00.000Z')
  });
  await createCourseProgress({
    user: studentThree.user._id,
    course: courseTwo._id,
    completedLessons: 1,
    totalLessons: 1,
    progressPercentage: 100,
    isCompleted: false,
    startedAt: new Date('2026-02-05T00:00:00.000Z')
  });

  const packageRecord = await createSubscriptionPackage({
    price: 500,
    courses: [courseOne._id, courseTwo._id]
  });
  const subscription = await createSubscription({
    user: studentOne.user._id,
    package: packageRecord._id,
    status: 'active'
  });
  await createApprovedPayment({
    userId: studentOne.user._id,
    subscriptionId: subscription._id,
    amount: 500,
    paymentReference: 'PAY-ADMIN-DETAIL-001'
  });

  const response = await request(suite.app)
    .get(`/api/analytics/admin/instructors/${instructor.user._id}`)
    .set(authHeader(admin.token));

  assert.equal(response.status, 200);
  assert.equal(response.body.summary.totalCourses, 2);
  assert.equal(response.body.summary.publishedCourses, 1);
  assert.equal(response.body.summary.totalStudents, 3);
  assert.equal(response.body.summary.totalRevenue, 500);
  assert.equal(response.body.summary.avgWatchPercentage, 75);
  assert.equal(response.body.summary.completedCourses, 1);
  assert.equal(response.body.summary.qualifiedViews, 2);
  assert.equal(response.body.summary.quizPassRate, 33);
  assert.deepEqual(response.body.monthlyEnrollments, [
    { _id: { year: 2026, month: 3 }, count: 2 },
    { _id: { year: 2026, month: 2 }, count: 1 }
  ]);

  const detailCourseOne = response.body.courses.find(
    (course) => course._id === courseOne._id.toString()
  );
  const detailCourseTwo = response.body.courses.find(
    (course) => course._id === courseTwo._id.toString()
  );

  assert.ok(detailCourseOne);
  assert.ok(detailCourseTwo);
  assert.equal(detailCourseOne.lessonsCount, 2);
  assert.equal(detailCourseOne.videosAssigned, 1);
  assert.equal(detailCourseOne.videosPending, 1);
  assert.equal(detailCourseOne.avgWatchPercentage, 75);
  assert.equal(detailCourseOne.qualifiedViews, 1);
  assert.equal(detailCourseOne.quizPassCount, 1);
  assert.equal(detailCourseOne.estimatedRevenue, 250);
  assert.equal(detailCourseOne.lessons[0].supportingFile, '/uploads/detail-intro.pdf');
  assert.equal(detailCourseOne.lessons[0].supportingFileName, 'detail-intro.pdf');

  assert.equal(detailCourseTwo.lessonsCount, 1);
  assert.equal(detailCourseTwo.videosAssigned, 0);
  assert.equal(detailCourseTwo.avgWatchPercentage, 75);
  assert.equal(detailCourseTwo.qualifiedViews, 1);
  assert.equal(detailCourseTwo.quizPassCount, 0);
  assert.equal(detailCourseTwo.estimatedRevenue, 250);
  assert.equal(detailCourseTwo.lessons[0].supportingFile, '/uploads/detail-studio.pdf');
});

test('public analytics captures production country headers and excludes staff traffic', async () => {
  const admin = await createUser({ role: 'admin' });

  const publicResponse = await request(suite.app)
    .post('/api/analytics/public')
    .set('CF-IPCountry', 'SA')
    .set('User-Agent', 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148')
    .send({
      eventType: 'page_view',
      path: '/chapters',
      title: 'Chapters',
      locale: 'en',
      visitorId: 'visitor_public_sa',
      sessionId: 'session_public_sa',
      referrer: 'https://google.com/search?q=aiqda',
    });

  const staffResponse = await request(suite.app)
    .post('/api/analytics/public')
    .set('CF-IPCountry', 'EG')
    .send({
      eventType: 'page_view',
      path: '/admin/analytics',
      title: 'Analytics',
      userRole: 'admin',
      visitorId: 'visitor_staff_eg',
      sessionId: 'session_staff_eg',
    });

  assert.equal(publicResponse.status, 204);
  assert.equal(staffResponse.status, 204);

  const storedEvents = await AnalyticsEvent.find().lean();
  assert.equal(storedEvents.length, 1);
  assert.equal(storedEvents[0].countryCode, 'SA');
  assert.equal(storedEvents[0].countryName, 'Saudi Arabia');

  const response = await request(suite.app)
    .get('/api/analytics/admin/measurement-center')
    .set(authHeader(admin.token));

  assert.equal(response.status, 200);
  assert.deepEqual(response.body.internal.analytics.acquisition.countries, [
    {
      label: 'Saudi Arabia',
      countryCode: 'SA',
      sessions: 1,
      activeUsers: 1,
      uniqueVisitors: 1,
      count: 1,
    },
  ]);
});

test('admin analytics applies the selected reporting range to internal metrics', async () => {
  const admin = await createUser({ role: 'admin' });
  const now = Date.now();

  await AnalyticsEvent.create([
    {
      eventType: 'page_view',
      path: '/recent',
      title: 'Recent Page',
      visitorId: 'visitor_recent',
      sessionId: 'session_recent',
      countryCode: 'SA',
      countryName: 'Saudi Arabia',
      createdAt: new Date(now - 3 * 24 * 60 * 60 * 1000),
      updatedAt: new Date(now - 3 * 24 * 60 * 60 * 1000),
    },
    {
      eventType: 'page_view',
      path: '/older',
      title: 'Older Page',
      visitorId: 'visitor_older',
      sessionId: 'session_older',
      countryCode: 'EG',
      countryName: 'Egypt',
      createdAt: new Date(now - 60 * 24 * 60 * 60 * 1000),
      updatedAt: new Date(now - 60 * 24 * 60 * 60 * 1000),
    },
  ]);

  const sevenDayResponse = await request(suite.app)
    .get('/api/analytics/admin/measurement-center?days=7')
    .set(authHeader(admin.token));
  const ninetyDayResponse = await request(suite.app)
    .get('/api/analytics/admin/measurement-center?days=90')
    .set(authHeader(admin.token));

  assert.equal(sevenDayResponse.status, 200);
  assert.equal(ninetyDayResponse.status, 200);
  assert.equal(sevenDayResponse.body.internal.analytics.windowDays, 7);
  assert.equal(ninetyDayResponse.body.internal.analytics.windowDays, 90);
  assert.equal(sevenDayResponse.body.internal.analytics.summary.sessions, 1);
  assert.equal(sevenDayResponse.body.internal.analytics.summary.pageViews, 1);
  assert.equal(ninetyDayResponse.body.internal.analytics.summary.sessions, 2);
  assert.equal(ninetyDayResponse.body.internal.analytics.summary.pageViews, 2);
  assert.equal(
    sevenDayResponse.body.internal.analytics.behavior.topPages.some((row) => row.path === '/older'),
    false
  );
  assert.equal(
    ninetyDayResponse.body.internal.analytics.behavior.topPages.some((row) => row.path === '/older'),
    true
  );
});

test('production content security policy allows analytics vendors', async () => {
  const response = await request(suite.app).get('/api/health');

  assert.equal(response.status, 200);
  const csp = response.headers['content-security-policy'];
  assert.match(csp, /https:\/\/www\.googletagmanager\.com/);
  assert.match(csp, /https:\/\/www\.google-analytics\.com/);
  assert.match(csp, /https:\/\/connect\.facebook\.net/);
});

test('production cors allows apex and www website origins', async () => {
  const apexResponse = await request(suite.app)
    .get('/api/health')
    .set('Origin', 'https://aiqda.pro');
  const wwwResponse = await request(suite.app)
    .get('/api/health')
    .set('Origin', 'https://www.aiqda.pro');

  assert.equal(apexResponse.status, 200);
  assert.equal(apexResponse.headers['access-control-allow-origin'], 'https://aiqda.pro');
  assert.equal(wwwResponse.status, 200);
  assert.equal(wwwResponse.headers['access-control-allow-origin'], 'https://www.aiqda.pro');
});

test('admin analytics reports the free preview conversion funnel', async () => {
  const admin = await createUser({ role: 'admin' });
  const send = (eventType, metadata = {}) => request(suite.app)
    .post('/api/analytics/public')
    .send({
      eventType,
      path: '/development/preview',
      visitorId: 'visitor_preview',
      sessionId: 'session_preview',
      metadata,
    });

  const previewMetadata = { source: 'free_preview', courseId: 'chapter_1' };
  for (const eventType of ['free_preview_start', 'free_preview_start', 'free_preview_complete', 'paywall_view', 'paywall_cta_click']) {
    assert.equal((await send(eventType, previewMetadata)).status, 204);
  }
  assert.equal((await send('begin_checkout', previewMetadata)).status, 204);
  assert.equal((await send('purchase', previewMetadata)).status, 204);
  // Purchases outside the preview flow must not count toward it.
  assert.equal((await send('purchase')).status, 204);

  const response = await request(suite.app)
    .get('/api/analytics/admin/measurement-center')
    .set(authHeader(admin.token));
  assert.equal(response.status, 200);

  const steps = Object.fromEntries(
    response.body.internal.analytics.freePreviewFunnel.steps.map((step) => [step.key, step])
  );
  assert.equal(steps.free_preview_start.count, 2);
  assert.equal(steps.free_preview_complete.count, 1);
  assert.equal(steps.paywall_view.count, 1);
  assert.equal(steps.paywall_cta_click.count, 1);
  assert.equal(steps.begin_checkout.count, 1);
  assert.equal(steps.purchase.count, 1);
  assert.equal(steps.purchase.conversionRate, 50);
});
