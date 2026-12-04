import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { analyticsAPI, financeAPI, usersAPI } from '../services/api';
import useAuthStore from '../store/authStore';
import LoadingSpinner from '../components/LoadingSpinner';
import InfoTooltip from '../components/InfoTooltip';
import ShareButtons from '../components/ShareButtons';
import { BRAND_NAMES, getLocalizedField } from '../i18n/translations';
import {
  pageVariants,
  fadeInUp,
  staggerContainer,
  cardVariants,
} from '../utils/animations';
import { useLocale } from '../i18n/useLocale';

// Lets a creator share their teaser: by default the public creator page
// (teaser + all their chapters), or a single chapter page scrolled to the teaser.
function TeaserShareCard({ creatorId, isRTL, locale }) {
  const [profile, setProfile] = useState(null);
  const [target, setTarget] = useState('profile');

  useEffect(() => {
    if (!creatorId) return undefined;
    let active = true;
    usersAPI.getCreatorPublic(creatorId)
      .then((response) => { if (active) setProfile(response.data); })
      .catch(() => { if (active) setProfile(null); });
    return () => { active = false; };
  }, [creatorId]);

  if (!profile) return null;

  const { creator, chapters = [] } = profile;
  const brand = isRTL ? BRAND_NAMES.ar : BRAND_NAMES.en;
  const selectedChapter = chapters.find((chapter) => chapter._id === target);
  const shareUrl = selectedChapter
    ? `${window.location.origin}/chapters/${selectedChapter._id}#creator-teaser`
    : `${window.location.origin}/creators/${creator._id}`;
  const chapterTitle = selectedChapter ? getLocalizedField(selectedChapter, 'title', locale) : '';
  const shareText = selectedChapter
    ? (isRTL ? `شاهد مقدمتي لفصل "${chapterTitle}" على ${brand}` : `Watch my intro to "${chapterTitle}" on ${brand}`)
    : (isRTL ? `تعرّف عليّ وشاهد فيديو التعريف الخاص بي على ${brand}` : `Meet me and watch my intro video on ${brand}`);

  return (
    <motion.section variants={fadeInUp} className="rounded-[28px] border border-slate-100 bg-white p-6 shadow-[0_20px_70px_-55px_rgba(15,23,42,0.35)]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[11px] uppercase tracking-[0.2em] text-primary-500">{isRTL ? 'شارك فيديو التعريف' : 'Share Your Teaser'}</p>
          <h3 className="mt-1 text-lg font-semibold text-slate-900">
            {isRTL ? 'ادعُ جمهورك لمشاهدة مقدمتك' : 'Bring your audience to your intro video'}
          </h3>
          <p className="mt-1 max-w-2xl text-sm text-slate-500">
            {isRTL
              ? 'يفتح الرابط صفحتك العامة مع فيديو التعريف وفصولك، مع معاينة غنية عند مشاركته.'
              : 'The link opens your public page with your teaser and chapters, and shows a rich preview when shared.'}
          </p>
        </div>
        {creator.teaserVimeoVideoId && (
          <Link
            to={selectedChapter ? `/chapters/${selectedChapter._id}#creator-teaser` : `/creators/${creator._id}`}
            className="text-sm font-medium text-primary-600 hover:underline"
          >
            {isRTL ? 'معاينة الصفحة ←' : 'Preview page →'}
          </Link>
        )}
      </div>

      {creator.teaserVimeoVideoId ? (
        <div className="mt-5 space-y-4">
          {chapters.length > 0 && (
            <label className="block max-w-md">
              <span className="text-xs font-medium text-slate-500">{isRTL ? 'ماذا تريد أن تشارك؟' : 'What do you want to share?'}</span>
              <select
                value={target}
                onChange={(event) => setTarget(event.target.value)}
                className="input-field mt-1 w-full"
              >
                <option value="profile">{isRTL ? 'صفحتي العامة (كل الفصول)' : 'My creator page (all chapters)'}</option>
                {chapters.map((chapter) => (
                  <option key={chapter._id} value={chapter._id}>
                    {(isRTL ? 'الفصل: ' : 'Chapter: ') + getLocalizedField(chapter, 'title', locale)}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="rounded-2xl border border-slate-100 bg-slate-50 px-4 py-3 text-sm text-slate-600 break-all" dir="ltr">
            {shareUrl}
          </div>
          <ShareButtons
            url={shareUrl}
            title={selectedChapter ? chapterTitle : creator.name}
            text={shareText}
            campaign={selectedChapter ? 'chapter_teaser' : 'creator_teaser'}
          />
        </div>
      ) : (
        <p className="mt-4 rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-3 text-sm text-slate-500">
          {isRTL
            ? 'لم تتم إضافة فيديو التعريف الخاص بك بعد. تواصل مع الإدارة لإضافته، وبعدها ستظهر روابط المشاركة هنا.'
            : "Your teaser video hasn't been added yet. Ask an admin to add it, and your share links will appear here."}
        </p>
      )}
    </motion.section>
  );
}

const clampPercentage = (value) => Math.max(0, Math.min(100, Math.round(Number(value) || 0)));

function formatMoney(value, isRTL) {
  const amount = (Number(value) || 0).toLocaleString(isRTL ? 'ar-SA' : 'en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${isRTL ? 'ر.س ' : 'SAR '}${amount}`;
}

function SectionHeader({ eyebrow, title, description, align = 'start' }) {
  return (
    <div className={align === 'center' ? 'text-center' : ''}>
      {eyebrow && (
        <span className="inline-flex items-center rounded-full border border-primary-100 bg-white/80 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.28em] text-primary-500 shadow-sm">
          {eyebrow}
        </span>
      )}
      <h2 className="mt-4 text-2xl font-semibold text-slate-900 sm:text-3xl">{title}</h2>
      {description && <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">{description}</p>}
    </div>
  );
}

function OverviewCard({ icon, value, label, accent, sublabel, info }) {
  return (
    <motion.div
      variants={cardVariants}
      className="card relative overflow-hidden border border-slate-100 bg-white shadow-[0_20px_60px_-40px_rgba(15,23,42,0.28)]"
    >
      <div className={`absolute inset-x-6 top-0 h-1 rounded-full bg-gradient-to-r ${accent}`} />
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-slate-500 flex items-center gap-2">
            {label}
            {info ? <InfoTooltip text={info} side="bottom" /> : null}
          </p>
          <p className="mt-3 text-3xl font-bold tracking-tight text-slate-900">{value}</p>
          {sublabel ? <p className="mt-2 text-xs text-slate-400">{sublabel}</p> : null}
        </div>
        <div className={`flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br text-xl shadow-sm ${accent}`}>
          <span className="drop-shadow-sm">{icon}</span>
        </div>
      </div>
    </motion.div>
  );
}

function ChartEmptyState({ message }) {
  return (
    <div className="flex min-h-[220px] items-center justify-center rounded-[28px] border border-dashed border-slate-200 bg-slate-50/70 px-6 text-center text-sm text-slate-400">
      {message}
    </div>
  );
}

function MetricRing({ label, value, sublabel, percentage, colorClasses }) {
  const progress = clampPercentage(percentage);
  const ringStyle = {
    background: `conic-gradient(${colorClasses.ring} 0deg ${progress * 3.6}deg, rgba(148, 163, 184, 0.14) ${progress * 3.6}deg 360deg)`,
  };

  return (
    <div className="rounded-[26px] border border-slate-100 bg-white/85 p-5 shadow-[0_18px_50px_-42px_rgba(15,23,42,0.45)]">
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-slate-500">{label}</p>
          <p className="mt-2 text-2xl font-bold text-slate-900">{value}</p>
          <p className="mt-1 text-xs text-slate-400">{sublabel}</p>
        </div>
        <div className="relative flex h-24 w-24 items-center justify-center rounded-full p-2" style={ringStyle}>
          <div className="absolute inset-[10px] rounded-full bg-white shadow-inner" />
          <div className="relative text-center">
            <p className={`text-lg font-bold ${colorClasses.text}`}>{progress}%</p>
            <p className="text-[10px] uppercase tracking-[0.24em] text-slate-400">Live</p>
          </div>
        </div>
      </div>
    </div>
  );
}

function TrendChart({ title, description, data, monthLabel, formatNumber, accentLabel, emptyText }) {
  if (!data.length) {
    return (
      <div className="card border border-slate-100 bg-white shadow-[0_24px_70px_-48px_rgba(15,23,42,0.32)]">
        <div className="mb-6 flex items-start justify-between gap-4">
          <div>
            <h3 className="text-lg font-semibold text-slate-900">{title}</h3>
            <p className="mt-1 text-sm text-slate-500">{description}</p>
          </div>
          <span className="rounded-full bg-primary-50 px-3 py-1 text-xs font-semibold text-primary-600">{accentLabel}</span>
        </div>
        <ChartEmptyState message={emptyText} />
      </div>
    );
  }

  const width = 720;
  const height = 260;
  const paddingX = 28;
  const paddingTop = 22;
  const paddingBottom = 38;
  const chartHeight = height - paddingTop - paddingBottom;
  const chartWidth = width - paddingX * 2;
  const maxValue = Math.max(...data.map((entry) => entry.count), 1);
  const gridValues = [0, Math.ceil(maxValue / 2), maxValue].filter((value, index, list) => list.indexOf(value) === index);

  const points = data.map((entry, index) => {
    const x = data.length === 1
      ? width / 2
      : paddingX + (chartWidth / (data.length - 1)) * index;
    const y = paddingTop + chartHeight - ((entry.count / maxValue) * chartHeight);
    return { ...entry, x, y };
  });

  const linePath = points
    .map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`)
    .join(' ');
  const areaPath = `${linePath} L ${points[points.length - 1].x} ${height - paddingBottom} L ${points[0].x} ${height - paddingBottom} Z`;

  return (
    <div className="card border border-slate-100 bg-white shadow-[0_24px_70px_-48px_rgba(15,23,42,0.32)]">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h3 className="text-lg font-semibold text-slate-900">{title}</h3>
          <p className="mt-1 text-sm text-slate-500">{description}</p>
        </div>
        <span className="rounded-full bg-primary-50 px-3 py-1 text-xs font-semibold text-primary-600">{accentLabel}</span>
      </div>

      <div className="rounded-[28px] border border-slate-100 bg-[radial-gradient(circle_at_top,rgba(236,72,153,0.12),transparent_42%),linear-gradient(180deg,rgba(255,255,255,0.98),rgba(248,250,252,0.98))] p-4">
        <svg viewBox={`0 0 ${width} ${height}`} className="h-[250px] w-full">
          {gridValues.map((value) => {
            const y = paddingTop + chartHeight - ((value / maxValue) * chartHeight);
            return (
              <g key={value}>
                <line x1={paddingX} y1={y} x2={width - paddingX} y2={y} stroke="rgba(148,163,184,0.16)" strokeDasharray="4 6" />
                <text x={paddingX - 8} y={y + 4} textAnchor="end" fontSize="11" fill="rgba(100,116,139,0.9)">
                  {formatNumber(value)}
                </text>
              </g>
            );
          })}

          <path d={areaPath} fill="url(#qualifiedViewsArea)" />
          <path
            d={linePath}
            fill="none"
            stroke="url(#qualifiedViewsLine)"
            strokeWidth="4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {points.map((point) => (
            <g key={`${point._id.year}-${point._id.month}`}>
              <circle cx={point.x} cy={point.y} r="6.5" fill="#fff" stroke="#ec4899" strokeWidth="3" />
              <text x={point.x} y={point.y - 14} textAnchor="middle" fontSize="11" fontWeight="600" fill="rgba(15,23,42,0.9)">
                {formatNumber(point.count)}
              </text>
              <text x={point.x} y={height - 12} textAnchor="middle" fontSize="11" fill="rgba(100,116,139,0.92)">
                {monthLabel(point)}
              </text>
            </g>
          ))}

          <defs>
            <linearGradient id="qualifiedViewsLine" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#ec4899" />
              <stop offset="50%" stopColor="#8b5cf6" />
              <stop offset="100%" stopColor="#22d3ee" />
            </linearGradient>
            <linearGradient id="qualifiedViewsArea" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="rgba(236,72,153,0.24)" />
              <stop offset="100%" stopColor="rgba(34,211,238,0.02)" />
            </linearGradient>
          </defs>
        </svg>
      </div>
    </div>
  );
}

function WatchQualityChart({ title, description, items, emptyText, formatNumber, isRTL }) {
  if (!items.length) {
    return (
      <div className="card border border-slate-100 bg-white shadow-[0_24px_70px_-48px_rgba(15,23,42,0.32)]">
        <h3 className="text-lg font-semibold text-slate-900">{title}</h3>
        <p className="mt-1 text-sm text-slate-500">{description}</p>
        <div className="mt-6">
          <ChartEmptyState message={emptyText} />
        </div>
      </div>
    );
  }

  return (
    <div className="card border border-slate-100 bg-white shadow-[0_24px_70px_-48px_rgba(15,23,42,0.32)]">
      <h3 className="text-lg font-semibold text-slate-900">{title}</h3>
      <p className="mt-1 text-sm text-slate-500">{description}</p>

      <div className="mt-6 space-y-4">
        {items.map((item) => {
          const watchPercentage = clampPercentage(item.avgCompletionPercentage || 0);
          const videoCoverage = item.lessonsCount > 0
            ? clampPercentage((item.videosAssigned / item.lessonsCount) * 100)
            : 0;

          return (
            <div key={item.courseId} className="rounded-[24px] border border-slate-100 bg-slate-50/80 p-4">
              <div className="mb-4 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold text-slate-900">{item.title}</p>
                  <p className="mt-1 text-xs text-slate-400">
                    {formatNumber(item.enrolledCount)} {isRTL ? 'عضو' : 'members'} • {formatNumber(item.quizPassRate)}% {isRTL ? 'نجاح الاختبارات' : 'quiz pass'}
                  </p>
                </div>
                <div className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-slate-600 shadow-sm">
                  {formatNumber(item.membersReachedThreshold || 0)}/{formatNumber(item.enrolledCount)} {isRTL ? 'وصلوا 80%' : 'reached 80%'}
                </div>
              </div>

              <div className="space-y-3">
                <div>
                  <div className="mb-1 flex items-center justify-between text-xs text-slate-500">
                    <span>{isRTL ? 'إكمال الفصل' : 'Chapter completion'}</span>
                    <span className="font-semibold text-slate-700">{watchPercentage}%</span>
                  </div>
                  <div className="h-2.5 overflow-hidden rounded-full bg-white">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${watchPercentage}%` }}
                      transition={{ duration: 0.5, ease: [0.25, 0.46, 0.45, 0.94] }}
                      className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-blue-500"
                    />
                  </div>
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between text-xs text-slate-500">
                    <span>{isRTL ? 'جاهزية الفيديو' : 'Video readiness'}</span>
                    <span className="font-semibold text-slate-700">
                      {formatNumber(item.videosAssigned)}/{formatNumber(item.lessonsCount)}
                    </span>
                  </div>
                  <div className="h-2.5 overflow-hidden rounded-full bg-white">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${videoCoverage}%` }}
                      transition={{ duration: 0.5, ease: [0.25, 0.46, 0.45, 0.94] }}
                      className="h-full rounded-full bg-gradient-to-r from-amber-400 to-pink-500"
                    />
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function ChapterIntelligence({ items, formatNumber, isRTL }) {
  if (!items.length) {
    return (
      <div className="card border border-slate-100 bg-white shadow-[0_24px_70px_-48px_rgba(15,23,42,0.32)]">
        <SectionHeader
          eyebrow={isRTL ? 'الفصول' : 'Chapters'}
          title={isRTL ? 'استخبارات الفصول' : 'Chapter Intelligence'}
          description={isRTL ? 'عند إنشاء الفصول ستظهر هنا مؤشرات الأداء المباشرة.' : 'Create a chapter to start seeing live performance breakdowns here.'}
        />
      </div>
    );
  }

  return (
    <div className="card border border-slate-100 bg-white shadow-[0_24px_70px_-48px_rgba(15,23,42,0.32)]">
      <SectionHeader
        eyebrow={isRTL ? 'الفصول' : 'Chapters'}
        title={isRTL ? 'استخبارات الفصول' : 'Chapter Intelligence'}
        description={isRTL
          ? 'نظرة أعمق على كل فصل من حيث المتابعة وجاهزية الأصول.'
          : 'A deeper read on every chapter across audience traction and asset readiness.'}
      />

      <motion.div variants={staggerContainer} initial="hidden" animate="visible" className="mt-8 grid gap-5 xl:grid-cols-2">
        {items.map((item) => {
          const watchPercentage = clampPercentage(item.avgCompletionPercentage || 0);
          const videoCoverage = item.lessonsCount > 0
            ? clampPercentage((item.videosAssigned / item.lessonsCount) * 100)
            : 0;

          return (
            <motion.div key={item.courseId} variants={cardVariants}>
              <Link
                to={`/chapters/${item.courseId}`}
                className="group block overflow-hidden rounded-[28px] border border-slate-100 bg-[linear-gradient(180deg,rgba(255,255,255,0.98),rgba(248,250,252,0.96))] p-5 shadow-[0_20px_70px_-50px_rgba(15,23,42,0.35)] transition-transform duration-300 hover:-translate-y-1"
              >
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-lg font-semibold text-slate-900 transition-colors group-hover:text-primary-600">{item.title}</h3>
                      <span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                        item.isPublished
                          ? 'bg-emerald-50 text-emerald-600'
                          : item.reviewStatus === 'pending_review'
                            ? 'bg-amber-50 text-amber-600'
                            : 'bg-slate-100 text-slate-500'
                      }`}>
                        {item.isPublished
                          ? (isRTL ? 'منشور' : 'Published')
                          : item.reviewStatus === 'pending_review'
                            ? (isRTL ? 'قيد المراجعة' : 'In Review')
                            : (isRTL ? 'مسودة' : 'Draft')}
                      </span>
                    </div>
                    <p className="mt-2 text-sm text-slate-500">
                      {formatNumber(item.enrolledCount)} {isRTL ? 'عضو' : 'members'} • {formatNumber(item.lessonsCount)} {isRTL ? 'محتوى' : 'lessons'}
                    </p>
                  </div>
                </div>

                <div className="mt-5 grid grid-cols-3 gap-3">
                  <div className="rounded-2xl bg-slate-50 p-3">
                    <p className="text-xs text-slate-400">{isRTL ? 'وصلوا إلى 80%' : 'Reached 80%'}</p>
                    <p className="mt-2 text-lg font-semibold text-slate-900">{formatNumber(item.membersReachedThreshold || 0)}/{formatNumber(item.enrolledCount)}</p>
                  </div>
                  <div className="rounded-2xl bg-slate-50 p-3">
                    <p className="text-xs text-slate-400">{isRTL ? 'متوسط الإكمال' : 'Avg Completion'}</p>
                    <p className="mt-2 text-lg font-semibold text-slate-900">{formatNumber(item.avgCompletionPercentage || 0)}%</p>
                  </div>
                  <div className="rounded-2xl bg-slate-50 p-3">
                    <p className="text-xs text-slate-400">{isRTL ? 'نجاح الاختبارات' : 'Quiz Pass'}</p>
                    <p className="mt-2 text-lg font-semibold text-slate-900">{formatNumber(item.quizPassRate)}%</p>
                  </div>
                </div>

                <div className="mt-5 space-y-3">
                  <div>
                    <div className="mb-1 flex items-center justify-between text-xs text-slate-500">
                      <span>{isRTL ? 'إكمال الفصل' : 'Chapter completion'}</span>
                      <span className="font-semibold text-slate-700">{watchPercentage}%</span>
                    </div>
                    <div className="h-2.5 overflow-hidden rounded-full bg-slate-100">
                      <div className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-blue-500" style={{ width: `${watchPercentage}%` }} />
                    </div>
                  </div>
                  <div>
                    <div className="mb-1 flex items-center justify-between text-xs text-slate-500">
                      <span>{isRTL ? 'جاهزية الفيديو' : 'Video readiness'}</span>
                      <span className="font-semibold text-slate-700">{formatNumber(item.videosAssigned)}/{formatNumber(item.lessonsCount)}</span>
                    </div>
                    <div className="h-2.5 overflow-hidden rounded-full bg-slate-100">
                      <div className="h-full rounded-full bg-gradient-to-r from-amber-400 to-pink-500" style={{ width: `${videoCoverage}%` }} />
                    </div>
                  </div>
                </div>
              </Link>
            </motion.div>
          );
        })}
      </motion.div>
    </div>
  );
}

function RevenueStatements({ statements, formatNumber, formatDate, isRTL }) {
  return (
    <div className="card border border-slate-100 bg-white shadow-[0_24px_70px_-48px_rgba(15,23,42,0.32)]">
      <SectionHeader
        eyebrow={isRTL ? 'الإيرادات' : 'Revenue'}
        title={isRTL ? 'كشوف الإيرادات' : 'Revenue Statements'}
        description={isRTL
          ? 'يظهر إيراد كل شهر هنا بعد أن تراجعه الإدارة وتعتمده. الأرقام الخاصة بالأعضاء أعداد فقط.'
          : 'Each month appears here once our team has reviewed and finalized it. Member figures are counts only.'}
      />

      {statements.length === 0 ? (
        <div className="mt-6">
          <ChartEmptyState
            message={isRTL
              ? 'لا توجد كشوف معتمدة بعد. سنخبرك فور اعتماد إيراد أول شهر.'
              : 'No finalized statements yet. We will notify you as soon as your first month is finalized.'}
          />
        </div>
      ) : (
        <div className="mt-8 space-y-5">
          {statements.map((statement) => (
            <div key={statement.period} className="rounded-[24px] border border-slate-100 bg-slate-50/80 p-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h3 className="text-lg font-semibold text-slate-900">
                    {isRTL ? statement.periodLabelAr : statement.periodLabel}
                  </h3>
                  <p className="mt-1 text-xs text-slate-400">
                    {statement.updated
                      ? (isRTL ? 'تم التحديث في' : 'Updated on')
                      : (isRTL ? 'تم الاعتماد في' : 'Finalized on')}{' '}
                    {formatDate(new Date(statement.finalizedAt), { day: 'numeric', month: 'short', year: 'numeric' })}
                  </p>
                </div>
                <div className="rounded-2xl bg-primary-50 px-4 py-2 text-right">
                  <p className="text-[11px] uppercase tracking-[0.2em] text-primary-500">{isRTL ? 'الإيراد المعتمد' : 'Finalized revenue'}</p>
                  <p className="mt-1 text-lg font-semibold text-primary-700">{formatMoney(statement.total, isRTL)}</p>
                  {statement.payment?.state === 'paid' && (
                    <p className="mt-1 text-xs font-medium text-emerald-600">
                      {isRTL ? 'تم الدفع في' : 'Paid on'} {formatDate(new Date(statement.payment.paidAt), { day: 'numeric', month: 'short', year: 'numeric' })}
                    </p>
                  )}
                  {statement.payment?.state === 'partially_paid' && (
                    <p className="mt-1 text-xs font-medium text-sky-600">{isRTL ? 'تم دفع جزء من المبلغ' : 'Partly paid'}</p>
                  )}
                  {['pending', 'approved'].includes(statement.payment?.state) && (
                    <p className="mt-1 text-xs font-medium text-amber-600">{isRTL ? 'الدفع قيد الانتظار' : 'Payment pending'}</p>
                  )}
                </div>
              </div>

              {statement.note ? (
                <p className="mt-4 rounded-2xl border border-amber-100 bg-amber-50 px-4 py-3 text-sm text-amber-800">
                  <span className="font-semibold">{isRTL ? 'ملاحظة الإدارة: ' : 'Note from Aiqda: '}</span>
                  {statement.note}
                </p>
              ) : null}

              <div className="mt-4 overflow-x-auto rounded-2xl border border-slate-100 bg-white">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 text-xs text-slate-500">
                    <tr>
                      <th className="px-4 py-2 text-start font-medium">{isRTL ? 'الفصل' : 'Chapter'}</th>
                      <th className="px-4 py-2 text-end font-medium">{isRTL ? 'الأعضاء المسجلون' : 'Enrolled members'}</th>
                      <th className="px-4 py-2 text-end font-medium">{isRTL ? 'وصلوا إلى 80%' : 'Reached 80%'}</th>
                      <th className="px-4 py-2 text-end font-medium">{isRTL ? 'لم يصلوا بعد' : 'Not yet'}</th>
                      <th className="px-4 py-2 text-end font-medium">{isRTL ? 'الإيراد' : 'Revenue'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {statement.chapters.map((chapter) => (
                      <tr key={chapter.courseId} className="border-t border-slate-100">
                        <td className="px-4 py-2 font-medium text-slate-900">{chapter.title}</td>
                        <td className="px-4 py-2 text-end text-slate-700">{formatNumber(chapter.enrolled)}</td>
                        <td className="px-4 py-2 text-end text-emerald-600">{formatNumber(chapter.reached)}</td>
                        <td className="px-4 py-2 text-end text-slate-500">{formatNumber(chapter.notYet)}</td>
                        <td className="px-4 py-2 text-end font-semibold text-slate-900">{formatMoney(chapter.amount, isRTL)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function InstructorDashboard() {
  const { isRTL, locale, formatDate, formatNumber } = useLocale();
  const { user } = useAuthStore();
  const [analytics, setAnalytics] = useState(null);
  const [statements, setStatements] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      // Statements load independently so a failure there never hides the analytics.
      const [analyticsRes, statementsRes] = await Promise.all([
        analyticsAPI.getInstructorAnalytics(),
        financeAPI.getMyStatements().catch(() => ({ data: [] })),
      ]);
      setAnalytics(analyticsRes.data);
      setStatements(statementsRes.data || []);
    } catch (error) {
      console.error('Failed to fetch instructor analytics:', error);
    } finally {
      setLoading(false);
    }
  };

  const monthlyTrend = useMemo(() => (
    [...(analytics?.monthlyStats || [])]
      .sort((a, b) => a._id.year - b._id.year || a._id.month - b._id.month)
      .slice(-6)
  ), [analytics]);

  const watchLeaders = useMemo(() => (
    [...(analytics?.courseStats || [])]
      .sort((a, b) => {
        if ((b.avgCompletionPercentage || 0) !== (a.avgCompletionPercentage || 0)) {
          return (b.avgCompletionPercentage || 0) - (a.avgCompletionPercentage || 0);
        }

        return b.enrolledCount - a.enrolledCount;
      })
      .slice(0, 6)
  ), [analytics]);

  const latestStatement = statements[0] || null;

  const stats = useMemo(() => ([
    {
      icon: '📚',
      accent: 'from-primary-400/25 to-fuchsia-400/25',
      value: formatNumber(analytics?.totalCourses || 0),
      label: isRTL ? 'الفصول' : 'Chapters',
      sublabel: `${formatNumber(analytics?.publishedCourses || 0)} ${isRTL ? 'منشور' : 'published'}`,
      info: isRTL ? 'إجمالي فصولك، وعدد المنشور منها للأعضاء.' : 'Total chapters you have, and how many are published to members.',
    },
    {
      icon: '👥',
      accent: 'from-emerald-400/25 to-cyan-400/25',
      value: formatNumber(analytics?.totalStudents || 0),
      label: isRTL ? 'الأعضاء' : 'Members',
      sublabel: `${formatNumber(analytics?.totalQualifiedViews || 0)} ${isRTL ? 'مشاهدة مؤهلة' : 'qualified views'}`,
      info: isRTL ? 'الأعضاء المسجّلون في فصولك. المشاهدة المؤهلة تعني إكمال جزء كافٍ من المحتوى.' : 'Members enrolled in your chapters. A qualified view means enough of the content was watched.',
    },
    {
      icon: '🎬',
      accent: 'from-amber-400/25 to-pink-400/25',
      value: formatNumber(analytics?.totalLessons || 0),
      label: isRTL ? 'المحتويات' : 'Lessons',
      sublabel: `${formatNumber(analytics?.videosAssigned || 0)} ${isRTL ? 'فيديو جاهز' : 'video-ready'}`,
      info: isRTL ? 'إجمالي الدروس في فصولك، وعدد ما تم تعيين فيديو له من قبل المدير.' : 'Total lessons across your chapters, and how many have a video assigned by an admin.',
    },
    {
      icon: '💰',
      accent: 'from-sky-400/25 to-indigo-400/25',
      value: latestStatement ? formatMoney(latestStatement.total, isRTL) : '—',
      label: isRTL ? 'آخر إيراد معتمد' : 'Latest Finalized Revenue',
      sublabel: latestStatement
        ? (isRTL ? latestStatement.periodLabelAr : latestStatement.periodLabel)
        : (isRTL ? 'لا يوجد كشف معتمد بعد' : 'No finalized statement yet'),
      info: isRTL ? 'يظهر إيرادك بعد أن تراجع الإدارة حساب الشهر وتعتمده.' : 'Your revenue appears once our team has reviewed and finalized the month.',
    },
  ]), [analytics, latestStatement, formatNumber, isRTL]);

  const ringMetrics = useMemo(() => {
    const publishRate = analytics?.totalCourses
      ? Math.round(((analytics?.publishedCourses || 0) / analytics.totalCourses) * 100)
      : 0;
    const videoReadiness = analytics?.totalLessons
      ? Math.round(((analytics?.videosAssigned || 0) / analytics.totalLessons) * 100)
      : 0;

    return [
      {
        label: isRTL ? 'متوسط إكمال الفصول' : 'Avg Chapter Completion',
        value: `${formatNumber(analytics?.avgCompletionPercentage || 0)}%`,
        sublabel: isRTL
          ? `${formatNumber(analytics?.membersReachedThreshold || 0)} عضو وصلوا إلى 80% من فصل`
          : `${formatNumber(analytics?.membersReachedThreshold || 0)} member-chapters reached 80%`,
        percentage: analytics?.avgCompletionPercentage || 0,
        colorClasses: { ring: '#06b6d4', text: 'text-cyan-600' },
      },
      {
        label: isRTL ? 'جاهزية الفيديو' : 'Video Readiness',
        value: `${formatNumber(analytics?.videosAssigned || 0)}/${formatNumber(analytics?.totalLessons || 0)}`,
        sublabel: isRTL ? 'المحتويات المرتبطة بفيديوهات حية' : 'Lessons currently wired to live video',
        percentage: videoReadiness,
        colorClasses: { ring: '#f59e0b', text: 'text-amber-600' },
      },
      {
        label: isRTL ? 'نسبة النشر' : 'Publishing Rate',
        value: `${formatNumber(analytics?.publishedCourses || 0)}/${formatNumber(analytics?.totalCourses || 0)}`,
        sublabel: isRTL ? 'الفصول المنشورة مقابل المسودات' : 'Published chapters versus drafts',
        percentage: publishRate,
        colorClasses: { ring: '#ec4899', text: 'text-pink-600' },
      },
      {
        label: isRTL ? 'نجاح الاختبارات' : 'Quiz Pass Rate',
        value: `${formatNumber(analytics?.quizPassRate || 0)}%`,
        sublabel: isRTL ? 'معدل النجاح عبر المحاولات المسجلة' : 'Success rate across recorded attempts',
        percentage: analytics?.quizPassRate || 0,
        colorClasses: { ring: '#6366f1', text: 'text-indigo-600' },
      },
    ];
  }, [analytics, formatNumber, isRTL]);

  const monthLabel = (entry) => {
    const date = new Date(Date.UTC(entry._id.year, entry._id.month - 1, 1));
    return formatDate(date, { month: 'short' });
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <LoadingSpinner size="lg" text={isRTL ? 'جارٍ تحميل تحليلات صانع المحتوى...' : 'Loading creator analytics...'} />
      </div>
    );
  }

  return (
    <motion.div variants={pageVariants} initial="hidden" animate="visible" className="space-y-8">
      <motion.section variants={fadeInUp} className="relative overflow-hidden rounded-[34px] border border-slate-100 bg-[radial-gradient(circle_at_top_left,rgba(236,72,153,0.14),transparent_32%),radial-gradient(circle_at_bottom_right,rgba(34,211,238,0.14),transparent_28%),linear-gradient(180deg,rgba(255,255,255,0.98),rgba(248,250,252,0.98))] p-8 shadow-[0_30px_90px_-60px_rgba(15,23,42,0.35)] sm:p-10">
        <div className="absolute -right-10 top-8 h-32 w-32 rounded-full bg-primary-100/40 blur-3xl" />
        <div className="absolute -left-6 bottom-0 h-36 w-36 rounded-full bg-cyan-100/50 blur-3xl" />
        <div className="relative">
          <SectionHeader
            eyebrow={isRTL ? 'لوحة المتابعة' : 'Performance Studio'}
            title={isRTL ? 'تحليلات صانع المحتوى' : 'Creator Analytics'}
            description={isRTL
              ? 'لوحة أكثر احترافية لمتابعة الأداء وجودة المشاهدة عبر فصولك.'
              : 'A more professional view of your audience traction and watch quality across every chapter.'}
          />
        </div>
      </motion.section>

      <TeaserShareCard creatorId={user?._id} isRTL={isRTL} locale={locale} />

      <motion.section variants={fadeInUp} className="rounded-[28px] border border-slate-100 bg-white p-6 shadow-[0_20px_70px_-55px_rgba(15,23,42,0.35)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[11px] uppercase tracking-[0.2em] text-primary-500">{isRTL ? 'باقات الاشتراك المخصصة' : 'Assigned Subscription Tiers'}</p>
            <h3 className="mt-1 text-lg font-semibold text-slate-900">{isRTL ? 'الباقات التي يمكنك النشر فيها' : 'Tiers you can publish lesson to'}</h3>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {(analytics?.assignedPackages || []).length > 0 ? (
            analytics.assignedPackages.map((pkg) => (
              <span
                key={pkg._id}
                className={`inline-flex items-center rounded-full border px-3 py-1.5 text-sm font-medium ${
                  pkg.isActive === false
                    ? 'border-slate-200 bg-slate-100 text-slate-500'
                    : 'border-primary-100 bg-primary-50 text-primary-600'
                }`}
              >
                {isRTL && pkg.nameAr ? pkg.nameAr : pkg.name}
                {pkg.isActive === false && (isRTL ? ' (غير نشطة)' : ' (inactive)')}
              </span>
            ))
          ) : (
            <p className="text-sm text-slate-400">
              {isRTL
                ? 'لم يتم تعيينك إلى أي باقة بعد. تواصل مع الإدارة لتعيين الباقات قبل نشر المحتوى.'
                : 'You have not been assigned to any tier yet. Contact an admin to get assigned before publishing lesson.'}
            </p>
          )}
        </div>
      </motion.section>

      <motion.div variants={staggerContainer} initial="hidden" animate="visible" className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((stat) => (
          <OverviewCard key={stat.label} {...stat} />
        ))}
      </motion.div>

      <motion.div variants={staggerContainer} initial="hidden" animate="visible" className="grid gap-8 xl:grid-cols-[1.35fr_0.95fr]">
        <motion.div variants={cardVariants}>
          <TrendChart
            title={isRTL ? 'اتجاه المشاهدات المؤهلة' : 'Qualified Views Trend'}
            description={isRTL ? 'متابعة شهرية للمشاهدات التي استوفت شروط التقدم في الفصول.' : 'Monthly movement of views that reached your chapter qualification threshold.'}
            data={monthlyTrend}
            monthLabel={monthLabel}
            formatNumber={formatNumber}
            accentLabel={isRTL ? 'آخر 6 أشهر' : 'Last 6 months'}
            emptyText={isRTL ? 'لا توجد مشاهدات مؤهلة كافية بعد لعرض الاتجاه الشهري.' : 'There is not enough qualified view activity yet to show a monthly trend.'}
          />
        </motion.div>

        <motion.div variants={cardVariants} className="card border border-slate-100 bg-[radial-gradient(circle_at_top,rgba(99,102,241,0.08),transparent_36%),linear-gradient(180deg,rgba(255,255,255,0.98),rgba(248,250,252,0.98))] shadow-[0_24px_70px_-48px_rgba(15,23,42,0.32)]">
          <h3 className="text-lg font-semibold text-slate-900">{isRTL ? 'عدادات الصحة العامة' : 'Performance Health'}</h3>
          <p className="mt-1 text-sm text-slate-500">
            {isRTL ? 'مؤشرات سريعة توضح مدى جاهزية مكتبتك ونضج متابعة الأعضاء.' : 'Fast visual indicators for library readiness and audience quality.'}
          </p>

          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            {ringMetrics.map((metric) => (
              <MetricRing key={metric.label} {...metric} />
            ))}
          </div>
        </motion.div>
      </motion.div>

      <motion.div variants={fadeInUp}>
        <RevenueStatements
          statements={statements}
          formatNumber={formatNumber}
          formatDate={formatDate}
          isRTL={isRTL}
        />
      </motion.div>

      <motion.div variants={staggerContainer} initial="hidden" animate="visible">
        <motion.div variants={cardVariants}>
          <WatchQualityChart
            title={isRTL ? 'إكمال الفصول' : 'Chapter Completion'}
            description={isRTL ? 'كم أكمل كل عضو من محتوى الفصل. يُحتسب الفصل لك عند وصول العضو إلى 80% منه.' : 'How much of each chapter its members have completed. A chapter counts for you once a member completes 80% of it.'}
            items={watchLeaders}
            emptyText={isRTL ? 'أضف محتوى ومشاهدات أكثر حتى تظهر مؤشرات الجودة هنا.' : 'Add more lesson activity to start seeing chapter watch quality insights here.'}
            formatNumber={formatNumber}
            isRTL={isRTL}
          />
        </motion.div>
      </motion.div>

      <motion.div variants={fadeInUp}>
        <ChapterIntelligence
          items={analytics?.courseStats || []}
          formatNumber={formatNumber}
          isRTL={isRTL}
        />
      </motion.div>
    </motion.div>
  );
}

export default InstructorDashboard;
