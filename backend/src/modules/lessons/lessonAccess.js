import Lesson from './lesson.model.js';
import { getSubscriptionAccessContext } from '../subscriptions/subscriptions.service.js';

// How a viewer is allowed into a lesson:
// - manager: admin or the chapter's own creator
// - member: enrolled member whose subscription covers the chapter (the only tracked mode)
// - free_preview: any signed-in user watching the chapter's first published content
export const LESSON_ACCESS_MODES = {
  MANAGER: 'manager',
  MEMBER: 'member',
  FREE_PREVIEW: 'free_preview',
};

// What the viewer still needs to unlock the rest of the chapter.
export const LESSON_LOCK_REASONS = {
  SUBSCRIPTION_REQUIRED: 'subscription_required',
  PLAN_UPGRADE_REQUIRED: 'plan_upgrade_required',
  ENROLLMENT_REQUIRED: 'enrollment_required',
};

export const ACCESS_DENIED_MESSAGE = 'Access denied. Insufficient permissions.';
export const SUBSCRIPTION_REQUIRED_MESSAGE = 'You need an active subscription to access this chapter';
export const PLAN_UPGRADE_REQUIRED_MESSAGE = 'Your current subscription does not include access to this chapter';

const LOCK_REASON_MESSAGES = {
  [LESSON_LOCK_REASONS.SUBSCRIPTION_REQUIRED]: SUBSCRIPTION_REQUIRED_MESSAGE,
  [LESSON_LOCK_REASONS.PLAN_UPGRADE_REQUIRED]: PLAN_UPGRADE_REQUIRED_MESSAGE,
  [LESSON_LOCK_REASONS.ENROLLMENT_REQUIRED]: ACCESS_DENIED_MESSAGE,
};

export class LessonAccessError extends Error {
  constructor(message, { code = null, details = null } = {}) {
    super(message);
    this.name = 'LessonAccessError';
    this.code = code;
    this.details = details;
  }
}

const toIdString = (value) => value?._id?.toString?.() || value?.toString?.() || null;

export const canManageCourseContent = (course, userId = null, userRole = null) => {
  if (userRole === 'admin') {
    return true;
  }

  if (userRole === 'instructor') {
    return toIdString(course?.instructor) === userId?.toString();
  }

  return false;
};

export const getFreePreviewLessonId = async (courseId) => {
  const lesson = await Lesson.findOne({ course: courseId, isPublished: true })
    .sort({ order: 1 })
    .select('_id')
    .lean();

  return lesson?._id?.toString() || null;
};

const getLockReason = ({ subscriptionAccess, isEnrolled }) => {
  if (!subscriptionAccess.hasActiveSubscription) {
    return LESSON_LOCK_REASONS.SUBSCRIPTION_REQUIRED;
  }
  if (!subscriptionAccess.hasCourseAccess) {
    return LESSON_LOCK_REASONS.PLAN_UPGRADE_REQUIRED;
  }
  if (!isEnrolled) {
    return LESSON_LOCK_REASONS.ENROLLMENT_REQUIRED;
  }
  return null;
};

const buildLockDetails = (lesson, lockReason, freePreviewLessonId) => ({
  lockReason,
  lessonId: lesson._id.toString(),
  freePreviewLessonId,
  course: {
    _id: toIdString(lesson.course),
    title: lesson.course?.title || '',
  },
});

export const buildLockedLessonError = (lesson, lockReason, freePreviewLessonId, message = null) => (
  new LessonAccessError(message || LOCK_REASON_MESSAGES[lockReason] || ACCESS_DENIED_MESSAGE, {
    code: lockReason,
    details: buildLockDetails(lesson, lockReason, freePreviewLessonId),
  })
);

// Expects `lesson.course` to be populated with instructor, isPublished, enrolledStudents and title.
export const resolveLessonAccess = async (lesson, userId = null, userRole = null) => {
  const course = lesson.course;

  if (canManageCourseContent(course, userId, userRole)) {
    return { mode: LESSON_ACCESS_MODES.MANAGER, lockReason: null, freePreviewLessonId: null };
  }

  if (!userId || !course?.isPublished || !lesson.isPublished) {
    throw new LessonAccessError(ACCESS_DENIED_MESSAGE);
  }

  const courseId = toIdString(course);
  const isEnrolled = (course.enrolledStudents || []).some(
    (studentId) => studentId.toString() === userId.toString()
  );
  const subscriptionAccess = await getSubscriptionAccessContext(userId, courseId);
  const lockReason = getLockReason({ subscriptionAccess, isEnrolled });

  if (!lockReason) {
    return { mode: LESSON_ACCESS_MODES.MEMBER, lockReason: null, freePreviewLessonId: null };
  }

  const freePreviewLessonId = await getFreePreviewLessonId(courseId);
  if (freePreviewLessonId === lesson._id.toString()) {
    return { mode: LESSON_ACCESS_MODES.FREE_PREVIEW, lockReason, freePreviewLessonId };
  }

  throw buildLockedLessonError(lesson, lockReason, freePreviewLessonId);
};

export const isLessonAccessError = (error) => error instanceof LessonAccessError;

export const buildLessonAccessErrorBody = (error) => ({
  error: error.message,
  ...(isLessonAccessError(error) && error.code ? { code: error.code, ...error.details } : {}),
});
