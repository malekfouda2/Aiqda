import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { getLocalizedField } from '../i18n/translations';
import { useLocale } from '../i18n/useLocale';
import { trackAnalyticsEvent } from '../utils/analytics';
import {
  FREE_PREVIEW_SOURCE,
  LESSON_LOCK_REASONS,
  buildSubscribeUrl,
  savePreviewReturnContext,
} from '../utils/freePreview';

const PERKS = [
  { icon: '🎬', en: 'Every content in this chapter', ar: 'كل محتويات هذا الفصل' },
  { icon: '📝', en: 'Quizzes to test your progress', ar: 'اختبارات لقياس تقدّمك' },
  { icon: '📎', en: 'Downloadable supporting files', ar: 'ملفات داعمة قابلة للتنزيل' },
  { icon: '🏆', en: 'Achievements when you complete chapters', ar: 'إنجازات عند إكمال الفصول' },
];

// Shown when a member opens content beyond the free preview, and as the
// end-of-preview upsell (variant="inline").
function PreviewPaywall({
  lockReason,
  course,
  lessonId = '',
  freePreviewLessonId = '',
  remainingCount = 0,
  variant = 'page',
  onEnroll = null,
}) {
  const { locale, isRTL } = useLocale();
  const [enrolling, setEnrolling] = useState(false);
  const trackedRef = useRef(false);
  const courseId = course?._id || '';
  const courseTitle = getLocalizedField(course, 'title', locale);
  const isEnrollment = lockReason === LESSON_LOCK_REASONS.ENROLLMENT_REQUIRED;
  const isUpgrade = lockReason === LESSON_LOCK_REASONS.PLAN_UPGRADE_REQUIRED;
  const subscribeUrl = buildSubscribeUrl(courseId, lessonId);
  const eventMetadata = {
    source: FREE_PREVIEW_SOURCE,
    courseId,
    lessonId,
    lockReason: lockReason || '',
    placement: variant,
  };

  useEffect(() => {
    if (trackedRef.current || !courseId) return;
    trackedRef.current = true;
    void trackAnalyticsEvent('paywall_view', { metadata: eventMetadata });
  }, [courseId]);

  const handleSubscribeClick = () => {
    savePreviewReturnContext({ courseId, lessonId, courseTitle });
    void trackAnalyticsEvent('paywall_cta_click', { metadata: eventMetadata });
  };

  const handleEnroll = async () => {
    if (!onEnroll) return;
    setEnrolling(true);
    try {
      await onEnroll();
    } finally {
      setEnrolling(false);
    }
  };

  const title = isEnrollment
    ? (isRTL ? 'سجّل في الفصل لمتابعة المشاهدة' : 'Enroll to continue watching')
    : isUpgrade
      ? (isRTL ? 'هذا الفصل غير مشمول في باقتك الحالية' : "This chapter isn't in your current plan")
      : variant === 'inline'
        ? (isRTL ? 'أعجبك المحتوى؟ تابع المشاهدة' : 'Enjoyed it? Keep watching')
        : (isRTL ? 'اشترك لمتابعة المشاهدة' : 'Subscribe to continue watching');

  const body = isEnrollment
    ? (isRTL
      ? `اشتراكك يشمل "${courseTitle}". سجّل الآن لتتابع من حيث توقفت.`
      : `Your subscription includes "${courseTitle}". Enroll now to pick up right where you left off.`)
    : isUpgrade
      ? (isRTL
        ? `رقِّ باقتك لفتح بقية محتويات "${courseTitle}".`
        : `Upgrade your plan to unlock the rest of "${courseTitle}".`)
      : (isRTL
        ? `شاهدت المحتوى المجاني من "${courseTitle}". اشترك لفتح ${remainingCount > 0 ? `${remainingCount} محتوى إضافي` : 'بقية الفصل'} ومواصلة تطوير مهاراتك.`
        : `You've watched the free content from "${courseTitle}". Subscribe to unlock ${remainingCount > 0 ? `${remainingCount} more content${remainingCount === 1 ? '' : 's'}` : 'the rest of the chapter'} and keep developing your skills.`);

  const primaryAction = isEnrollment ? (
    <button
      type="button"
      onClick={handleEnroll}
      disabled={enrolling}
      className="btn-primary w-full sm:w-auto px-6 py-3 text-base"
    >
      {enrolling
        ? (isRTL ? 'جارٍ التسجيل...' : 'Enrolling...')
        : (isRTL ? 'سجّل وتابع ←' : 'Enroll & Continue →')}
    </button>
  ) : (
    <Link
      to={subscribeUrl}
      onClick={handleSubscribeClick}
      className="btn-primary w-full sm:w-auto px-6 py-3 text-base justify-center"
    >
      {isUpgrade
        ? (isRTL ? 'رقِّ الباقة ←' : 'Upgrade Plan →')
        : (isRTL ? 'استعرض الباقات ←' : 'View Plans →')}
    </Link>
  );

  if (variant === 'inline') {
    return (
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="card mb-6 border-primary-200 bg-gradient-to-r from-primary-500/8 via-white to-cyan-500/8"
      >
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-start gap-4">
            <div className="w-14 h-14 shrink-0 rounded-2xl bg-white flex items-center justify-center border border-primary-100">
              <span className="text-2xl">✨</span>
            </div>
            <div>
              <h3 className="font-semibold text-gray-900 text-lg mb-1">{title}</h3>
              <p className="text-sm text-gray-500">{body}</p>
            </div>
          </div>
          {primaryAction}
        </div>
      </motion.div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="card max-w-2xl mx-auto text-center"
    >
      <div className="w-20 h-20 mx-auto mb-5 rounded-3xl bg-gradient-to-br from-primary-50 to-cyan-50 flex items-center justify-center border border-primary-200">
        <span className="text-4xl">🔒</span>
      </div>
      {courseTitle && (
        <p className="text-xs uppercase tracking-[0.22em] text-gray-400 mb-2">{courseTitle}</p>
      )}
      <h2 className="text-2xl sm:text-3xl font-bold text-gray-900 mb-3">{title}</h2>
      <p className="text-gray-500 mb-6">{body}</p>

      {!isEnrollment && (
        <ul className={`grid sm:grid-cols-2 gap-3 mb-8 ${isRTL ? 'text-right' : 'text-left'}`}>
          {PERKS.map((perk) => (
            <li key={perk.en} className="flex items-center gap-3 rounded-2xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-700">
              <span className="text-lg">{perk.icon}</span>
              <span>{isRTL ? perk.ar : perk.en}</span>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
        {primaryAction}
        {freePreviewLessonId && freePreviewLessonId !== lessonId && (
          <Link
            to={`/development/${freePreviewLessonId}`}
            className="btn-secondary w-full sm:w-auto px-6 py-3 text-base justify-center"
          >
            {isRTL ? 'أعد مشاهدة المحتوى المجاني' : 'Rewatch Free Content'}
          </Link>
        )}
      </div>

      {courseId && (
        <Link to={`/chapters/${courseId}`} className="inline-block mt-6 text-sm text-gray-500 hover:text-gray-900">
          {isRTL ? 'العودة إلى الفصل' : 'Back to Chapter'}
        </Link>
      )}
    </motion.div>
  );
}

export default PreviewPaywall;
