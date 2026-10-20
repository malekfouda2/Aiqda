// Free preview → subscription conversion helpers.
// The return context survives the Tap checkout redirect (same tab), so after paying
// the member lands back on the content they were blocked on.

export const FREE_PREVIEW_SOURCE = 'free_preview';

export const LESSON_LOCK_REASONS = {
  SUBSCRIPTION_REQUIRED: 'subscription_required',
  PLAN_UPGRADE_REQUIRED: 'plan_upgrade_required',
  ENROLLMENT_REQUIRED: 'enrollment_required',
};

// Watch share at which the preview counts as "finished" and the upsell appears.
export const FREE_PREVIEW_COMPLETE_PERCENTAGE = 85;

const RETURN_CONTEXT_STORAGE_KEY = 'aiqda.freePreview.returnContext';
const RETURN_CONTEXT_TTL_MS = 24 * 60 * 60 * 1000;

export const isLessonLockReason = (code) => Object.values(LESSON_LOCK_REASONS).includes(code);

export const buildSubscribeUrl = (courseId, lessonId = '') => {
  const params = new URLSearchParams();
  if (courseId) params.set('chapter', courseId);
  if (lessonId) params.set('content', lessonId);
  const query = params.toString();
  return `/dashboard/subscription${query ? `?${query}` : ''}`;
};

export const savePreviewReturnContext = ({ courseId, lessonId = '', courseTitle = '' }) => {
  if (!courseId) return;
  try {
    window.sessionStorage.setItem(RETURN_CONTEXT_STORAGE_KEY, JSON.stringify({
      courseId,
      lessonId,
      courseTitle,
      savedAt: Date.now(),
    }));
  } catch {
    // Storage can be unavailable (private mode); the flow still works without the return link.
  }
};

export const readPreviewReturnContext = () => {
  try {
    const raw = window.sessionStorage.getItem(RETURN_CONTEXT_STORAGE_KEY);
    if (!raw) return null;
    const context = JSON.parse(raw);
    if (!context?.courseId || Date.now() - Number(context.savedAt || 0) > RETURN_CONTEXT_TTL_MS) {
      window.sessionStorage.removeItem(RETURN_CONTEXT_STORAGE_KEY);
      return null;
    }
    return context;
  } catch {
    return null;
  }
};

export const clearPreviewReturnContext = () => {
  try {
    window.sessionStorage.removeItem(RETURN_CONTEXT_STORAGE_KEY);
  } catch {
    // Ignore storage failures.
  }
};

export const getLocationPath = (location) => (
  location ? `${location.pathname || ''}${location.search || ''}${location.hash || ''}` : ''
);
