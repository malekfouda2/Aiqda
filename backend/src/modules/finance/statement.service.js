import mongoose from 'mongoose';
import Course from '../courses/course.model.js';
import Lesson from '../lessons/lesson.model.js';
import User from '../users/user.model.js';
import { LessonProgress } from '../analytics/progress.model.js';
import InstructorEarning from './instructorEarning.model.js';
import ChapterEntitlement from './chapterEntitlement.model.js';
import CreatorStatement from './creatorStatement.model.js';
import PayoutBatch from './payoutBatch.model.js';
import {
  toMinor, fromMinor, FULL_BPS, COMPLETION_THRESHOLD_BPS,
} from './finance.money.js';
import { recordFinanceAudit } from './audit.service.js';
import {
  syncMemberShares, syncOpenShares, WIN_STATUSES, SHARE_RULE,
} from './shares.service.js';
import {
  parsePeriod, periodBounds, periodOf, hasPeriodEnded,
} from './finance.period.js';
import { notify } from '../notifications/notify.js';
import { sendEmail } from '../../utils/email.js';
import { buildCreatorStatementFinalizedEmail } from '../../utils/emailTemplates.js';

// Earnings that are not revenue for the creator: cancelled by a refund or chargeback, or put
// on hold by an admin (held amounts are reported to the admin separately).
const EXCLUDED_EARNING_STATUSES = ['pending_completion', 'voided', 'reversed', 'on_hold'];
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MONTH_NAMES_AR = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

const toId = (value) => (value?._id || value)?.toString();
const actorIdOf = (actor) => actor?.id || actor?._id || null;

export const periodLabel = (period, arabic = false) => {
  const { year, month } = parsePeriod(period);
  return `${(arabic ? MONTH_NAMES_AR : MONTH_NAMES)[month - 1]} ${year}`;
};

const assertInstructorId = (instructorId) => {
  if (!mongoose.isValidObjectId(instructorId)) throw new Error('Creator not found.');
};

// Enrolled / reached-80% / not-yet counts for one chapter, as of now. Uses the same
// completion maths as eligibility.service.js. Returns numbers only.
const countChapterMembers = async (course) => {
  // Admins and creators can enrol to preview a chapter; only real members are counted.
  const members = await User.find({ _id: { $in: course.enrolledStudents || [] }, role: 'student' })
    .select('_id')
    .lean();
  const enrolledIds = members.map((member) => member._id);
  const enrolledCount = enrolledIds.length;
  if (enrolledCount === 0) return { enrolledCount: 0, reachedCount: 0, notYetCount: 0 };

  const publishedLessons = await Lesson.find({ course: course._id, isPublished: true }).select('_id').lean();
  const totalRequired = publishedLessons.length;
  if (totalRequired === 0) return { enrolledCount, reachedCount: 0, notYetCount: enrolledCount };

  const completedByMember = await LessonProgress.aggregate([
    {
      $match: {
        course: course._id,
        isQualified: true,
        user: { $in: enrolledIds },
        lesson: { $in: publishedLessons.map((lesson) => lesson._id) },
      },
    },
    { $group: { _id: '$user', completed: { $sum: 1 } } },
  ]);
  const reachedCount = completedByMember.filter((row) => (
    Math.floor((row.completed / totalRequired) * FULL_BPS) >= COMPLETION_THRESHOLD_BPS
  )).length;

  return { enrolledCount, reachedCount, notYetCount: enrolledCount - reachedCount };
};

// Live calculation of a creator's month: money from earnings whose member reached the
// completion threshold inside the month, plus current member counts per chapter.
const computeChapters = async (instructorId, period) => {
  const { start, end } = periodBounds(period);
  // Bring every involved member's shares up to date before reading amounts.
  const members = await InstructorEarning.distinct('user', {
    instructor: instructorId, eligibilityAt: { $gte: start, $lt: end },
  });
  for (const memberId of members) await syncMemberShares(memberId);

  const earningRows = await InstructorEarning.aggregate([
    {
      $match: {
        instructor: new mongoose.Types.ObjectId(toId(instructorId)),
        eligibilityAt: { $gte: start, $lt: end },
        status: { $nin: EXCLUDED_EARNING_STATUSES },
      },
    },
    {
      $group: {
        _id: '$course',
        calculatedMinor: { $sum: '$eligibleMinor' },
        wins: { $sum: { $cond: [{ $eq: ['$kind', 'adjustment'] }, 0, 1] } },
        // Money a win lost because the member's payment had no pool left.
        cappedMinor: { $sum: { $subtract: ['$maxPotentialMinor', '$eligibleMinor'] } },
      },
    },
  ]);
  const statsByCourse = new Map(earningRows.map((row) => [toId(row._id), row]));
  const calculatedByCourse = new Map(earningRows.map((row) => [toId(row._id), row.calculatedMinor]));

  const courses = await Course.find({
    $or: [{ instructor: instructorId }, { _id: { $in: earningRows.map((row) => row._id) } }],
  }).select('title enrolledStudents createdAt').sort({ createdAt: 1 }).lean();

  const chapters = [];
  for (const course of courses) {
    const courseId = toId(course._id);
    chapters.push({
      course: course._id,
      courseTitleSnapshot: course.title || '',
      calculatedMinor: calculatedByCourse.get(courseId) || 0,
      winsCount: statsByCourse.get(courseId)?.wins || 0,
      cappedMinor: statsByCourse.get(courseId)?.cappedMinor || 0,
      ...(await countChapterMembers(course)),
    });
    calculatedByCourse.delete(courseId);
  }
  // Earnings of chapters that were deleted since still belong on the statement.
  for (const [courseId, calculatedMinor] of calculatedByCourse) {
    const entitlement = await ChapterEntitlement.findOne({ course: courseId, courseTitleSnapshot: { $ne: '' } })
      .select('courseTitleSnapshot')
      .lean();
    chapters.push({
      course: new mongoose.Types.ObjectId(courseId),
      courseTitleSnapshot: entitlement ? `${entitlement.courseTitleSnapshot} (deleted)` : 'Deleted chapter',
      calculatedMinor,
      winsCount: statsByCourse.get(courseId)?.wins || 0,
      cappedMinor: statsByCourse.get(courseId)?.cappedMinor || 0,
      enrolledCount: 0,
      reachedCount: 0,
      notYetCount: 0,
    });
  }
  return chapters;
};

// Amount an admin has put on hold for this creator's month. Not part of the statement.
const computeHeldMinor = async (instructorId, period) => {
  const { start, end } = periodBounds(period);
  const rows = await InstructorEarning.aggregate([
    {
      $match: {
        instructor: new mongoose.Types.ObjectId(toId(instructorId)),
        eligibilityAt: { $gte: start, $lt: end },
        status: 'on_hold',
      },
    },
    { $group: { _id: null, heldMinor: { $sum: '$eligibleMinor' } } },
  ]);
  return rows[0]?.heldMinor || 0;
};

// Where the actual payout of a creator's month stands. Payouts are recorded separately (earnings
// queue and payout batches), so this is derived from the month's earnings, never stored.
const computePaymentStatus = async (instructorId, period) => {
  const { start, end } = periodBounds(period);
  const earnings = await InstructorEarning.find({
    instructor: instructorId,
    eligibilityAt: { $gte: start, $lt: end },
    status: { $nin: EXCLUDED_EARNING_STATUSES },
  }).select('status eligibleMinor approvedMinor paidMinor payoutBatches').lean();

  const dueMinor = earnings.reduce((acc, e) => acc + Math.max(e.eligibleMinor || 0, e.approvedMinor || 0), 0);
  const paidMinor = earnings.reduce((acc, e) => acc + (e.paidMinor || 0), 0);
  let state = 'nothing_due';
  if (dueMinor > 0) {
    if (paidMinor >= dueMinor) state = 'paid';
    else if (paidMinor > 0) state = 'partially_paid';
    else if (earnings.some((e) => e.status === 'approved_for_payout')) state = 'approved';
    else state = 'pending';
  }

  let paidAt = null;
  if (paidMinor > 0) {
    const batch = await PayoutBatch.findOne({
      _id: { $in: earnings.flatMap((e) => e.payoutBatches || []) },
      settlementAt: { $ne: null },
    }).sort({ settlementAt: -1 }).select('settlementAt').lean();
    paidAt = batch?.settlementAt || null;
  }
  return { state, dueMinor, paidMinor, paidAt };
};

const serializePayment = (payment) => ({
  state: payment.state,
  due: fromMinor(payment.dueMinor),
  paid: fromMinor(payment.paidMinor),
  paidAt: payment.paidAt,
});

const applyOverrides = (chapters, overrides = []) => {
  const overrideByCourse = new Map(overrides.map((entry) => [toId(entry.course), entry.finalMinor]));
  return chapters.map((chapter) => ({
    ...chapter,
    finalMinor: overrideByCourse.has(toId(chapter.course))
      ? overrideByCourse.get(toId(chapter.course))
      : chapter.calculatedMinor,
  }));
};

const sumMinor = (chapters, field) => chapters.reduce((acc, chapter) => acc + (chapter[field] || 0), 0);

const serializeChapter = (chapter) => ({
  courseId: toId(chapter.course),
  title: chapter.courseTitleSnapshot,
  enrolled: chapter.enrolledCount,
  reached: chapter.reachedCount,
  notYet: chapter.notYetCount,
  wins: chapter.winsCount || 0,
  capped: fromMinor(chapter.cappedMinor || 0),
  calculated: fromMinor(chapter.calculatedMinor),
  final: fromMinor(chapter.finalMinor),
  edited: chapter.finalMinor !== chapter.calculatedMinor,
});

// Admin view of one creator's month. Finalized statements are returned exactly as frozen.
const buildAdminView = async (instructor, period, doc) => {
  const finalized = doc?.status === 'finalized';
  const liveChapters = await computeChapters(instructor._id, period);
  const chapters = finalized ? doc.published.chapters : applyOverrides(liveChapters, doc?.overrides);
  // A refund, chargeback or hold after finalization changes the calculation behind a frozen
  // statement. Surface it so the admin can reopen and correct instead of it going unnoticed.
  const liveCalculatedMinor = sumMinor(liveChapters, 'calculatedMinor');
  // An adjustment that makes an edited amount payable brings the calculation up to the final
  // amount; that is not a change the admin needs to review.
  const calculationChanged = finalized
    && liveCalculatedMinor !== sumMinor(chapters, 'calculatedMinor')
    && liveCalculatedMinor !== sumMinor(chapters, 'finalMinor');
  // Money on this statement that no earning backs yet, so payouts would not pay it.
  const liveByCourse = new Map(liveChapters.map((chapter) => [toId(chapter.course), chapter.calculatedMinor]));
  const unbackedMinor = chapters.reduce(
    (acc, chapter) => acc + Math.max(0, chapter.finalMinor - (liveByCourse.get(toId(chapter.course)) || 0)),
    0,
  );

  return {
    instructorId: toId(instructor._id),
    name: instructor.name || '',
    email: instructor.email || '',
    period,
    periodLabel: periodLabel(period),
    currency: doc?.currency || 'SAR',
    status: doc?.status || 'draft',
    revision: doc?.revision || 0,
    note: doc?.note || '',
    finalizedAt: finalized ? doc.finalizedAt : null,
    hasPublishedVersion: Boolean(doc?.published),
    canFinalize: !finalized && hasPeriodEnded(period),
    calculationChanged,
    unbackedTotal: fromMinor(unbackedMinor),
    currentCalculatedTotal: fromMinor(liveCalculatedMinor),
    heldTotal: fromMinor(await computeHeldMinor(instructor._id, period)),
    hasEdits: Boolean(doc?.overrides?.length || doc?.note),
    payment: serializePayment(await computePaymentStatus(instructor._id, period)),
    chapters: chapters.map(serializeChapter),
    calculatedTotal: fromMinor(sumMinor(chapters, 'calculatedMinor')),
    finalTotal: fromMinor(sumMinor(chapters, 'finalMinor')),
  };
};

const findInstructor = async (instructorId) => {
  assertInstructorId(instructorId);
  const instructor = await User.findById(instructorId).select('name email role').lean();
  if (!instructor || instructor.role !== 'instructor') throw new Error('Creator not found.');
  return instructor;
};

// Every creator for the month: those owning chapters, with earnings in the month, or with a saved statement.
export const listStatements = async (period) => {
  const { start, end } = periodBounds(period);
  const [courseOwners, earningOwners, docs] = await Promise.all([
    Course.distinct('instructor'),
    InstructorEarning.distinct('instructor', { eligibilityAt: { $gte: start, $lt: end } }),
    CreatorStatement.find({ period }).lean(),
  ]);
  const docByInstructor = new Map(docs.map((doc) => [toId(doc.instructor), doc]));
  const instructorIds = [...new Set([...courseOwners, ...earningOwners, ...docs.map((doc) => doc.instructor)].map(toId))];
  const instructors = await User.find({ _id: { $in: instructorIds }, role: 'instructor' })
    .select('name email')
    .sort({ name: 1 })
    .lean();

  const statements = [];
  for (const instructor of instructors) {
    statements.push(await buildAdminView(instructor, period, docByInstructor.get(toId(instructor._id))));
  }
  return { period, periodLabel: periodLabel(period), periodEnded: hasPeriodEnded(period), statements };
};

export const getStatement = async (instructorId, period) => {
  const instructor = await findInstructor(instructorId);
  parsePeriod(period);
  const doc = await CreatorStatement.findOne({ instructor: instructorId, period }).lean();
  return buildAdminView(instructor, period, doc);
};

// Save the admin's per-chapter amounts and note on a draft statement.
// chapters: [{ courseId, final }] in decimal SAR. Amounts equal to the calculated value are not stored
// as overrides, so they keep following the calculation until the statement is finalized.
export const saveStatementDraft = async (instructorId, period, { chapters = [], note = '' } = {}, actor = null) => {
  const instructor = await findInstructor(instructorId);
  const existing = await CreatorStatement.findOne({ instructor: instructorId, period });
  if (existing?.status === 'finalized') {
    throw new Error('This statement is finalized. Reopen it before editing.');
  }

  const computed = await computeChapters(instructorId, period);
  const calculatedByCourse = new Map(computed.map((chapter) => [toId(chapter.course), chapter.calculatedMinor]));
  const overrides = [];
  for (const entry of Array.isArray(chapters) ? chapters : []) {
    const courseId = toId(entry?.courseId);
    if (!calculatedByCourse.has(courseId)) {
      throw new Error('A chapter in this statement does not belong to this creator.');
    }
    const amount = Number(entry.final);
    if (entry.final === '' || entry.final == null || !Number.isFinite(amount) || amount < 0) {
      throw new Error('Chapter amounts must be zero or a positive number.');
    }
    // Never round an admin's figure silently.
    if (Math.abs(amount * 100 - Math.round(amount * 100)) > 1e-6) {
      throw new Error('Chapter amounts can have at most two decimal places.');
    }
    const finalMinor = toMinor(amount);
    if (finalMinor !== calculatedByCourse.get(courseId)) {
      overrides.push({ course: courseId, finalMinor });
    }
  }

  const oldState = existing ? { overrides: existing.toObject().overrides, note: existing.note } : null;
  const doc = existing || new CreatorStatement({ instructor: instructorId, period });
  doc.overrides = overrides;
  doc.note = String(note || '').trim();
  await doc.save();

  await recordFinanceAudit({
    actorType: actor ? 'admin' : 'system',
    actorId: actorIdOf(actor),
    action: 'statement.edited',
    targetType: 'CreatorStatement',
    targetId: doc._id,
    oldState,
    newState: { overrides, note: doc.note },
    relatedRef: period,
  });

  return buildAdminView(instructor, period, doc.toObject());
};

// Tell the creator their month is final. Never throws back into the finalize flow.
const announceStatement = async (instructor, period, totalMinor, currency, updated) => {
  const totalLabel = `${fromMinor(totalMinor).toFixed(2)} ${currency}`;
  const label = periodLabel(period);
  const labelAr = periodLabel(period, true);

  await notify.user(instructor._id, {
    type: updated ? 'creator_statement_updated' : 'creator_statement_finalized',
    title: updated ? 'Revenue statement updated' : 'Revenue statement finalized',
    titleAr: updated ? 'تم تحديث كشف الإيرادات' : 'تم اعتماد كشف الإيرادات',
    message: updated
      ? `We have updated the calculation of your revenue for ${label}: ${totalLabel}.`
      : `We have finalized the calculation of your revenue for ${label}: ${totalLabel}.`,
    messageAr: updated
      ? `قمنا بتحديث حساب إيراداتك عن شهر ${labelAr}: ${totalLabel}.`
      : `انتهينا من حساب إيراداتك عن شهر ${labelAr}: ${totalLabel}.`,
    link: '/creator',
    metadata: { period },
  });

  if (!instructor.email) return;
  try {
    const template = buildCreatorStatementFinalizedEmail({
      fullName: instructor.name || 'Creator',
      periodLabel: label,
      totalLabel,
      updated,
    });
    await sendEmail({
      to: instructor.email, subject: template.subject, text: template.text, html: template.html,
    });
  } catch (error) {
    console.error('Failed to send creator statement email:', error?.message || error);
  }
};

// Freeze the month and publish it to the creator. `expectedTotal` (decimal SAR) is the total the
// admin confirmed on screen: if the figures moved since then, nothing is finalized.
export const finalizeStatement = async (instructorId, period, actor = null, { expectedTotal = null } = {}) => {
  const instructor = await findInstructor(instructorId);
  if (!hasPeriodEnded(period)) {
    throw new Error('A statement can only be finalized after its month has ended.');
  }

  const existing = await CreatorStatement.findOne({ instructor: instructorId, period }).lean();
  if (existing?.status === 'finalized') throw new Error('This statement is already finalized.');

  const chapters = applyOverrides(await computeChapters(instructorId, period), existing?.overrides);
  const finalTotalMinor = sumMinor(chapters, 'finalMinor');
  if (expectedTotal != null && toMinor(expectedTotal) !== finalTotalMinor) {
    throw new Error('The figures for this statement changed since you opened it. Review it again before finalizing.');
  }

  const updated = Boolean(existing?.published);
  const previousTotalMinor = existing?.published?.finalTotalMinor ?? null;
  const previousRevision = existing?.revision || 0;
  const revision = previousRevision + 1;
  const finalizedAt = new Date();
  const note = existing?.note || '';

  // Atomic claim: only one request can move this exact draft revision to finalized, so a
  // double submit can never publish twice or notify the creator twice.
  let doc;
  try {
    doc = await CreatorStatement.findOneAndUpdate(
      {
        instructor: instructorId, period, status: 'draft', revision: previousRevision,
      },
      {
        $set: {
          status: 'finalized',
          revision,
          finalizedAt,
          finalizedBy: actorIdOf(actor),
          published: {
            chapters, finalTotalMinor, note, finalizedAt, revision,
          },
        },
      },
      { new: true, upsert: true, setDefaultsOnInsert: true },
    );
  } catch (error) {
    if (error?.code === 11000) throw new Error('This statement was just changed by someone else. Reload and try again.');
    throw error;
  }

  await recordFinanceAudit({
    actorType: actor ? 'admin' : 'system',
    actorId: actorIdOf(actor),
    action: 'statement.finalized',
    targetType: 'CreatorStatement',
    targetId: doc._id,
    oldState: updated ? { finalTotalMinor: previousTotalMinor } : null,
    newState: {
      revision,
      finalTotalMinor,
      calculatedTotalMinor: sumMinor(chapters, 'calculatedMinor'),
      chapters: chapters.map((chapter) => ({
        course: toId(chapter.course), calculatedMinor: chapter.calculatedMinor, finalMinor: chapter.finalMinor,
      })),
      note,
    },
    relatedRef: period,
  });

  await announceStatement(instructor, period, finalTotalMinor, doc.currency, updated);
  return buildAdminView(instructor, period, doc.toObject());
};

// Put a finalized statement back into draft. The creator keeps seeing the published version.
export const reopenStatement = async (instructorId, period, actor = null) => {
  const instructor = await findInstructor(instructorId);
  const doc = await CreatorStatement.findOne({ instructor: instructorId, period });
  if (!doc || doc.status !== 'finalized') throw new Error('Only a finalized statement can be reopened.');

  // Carry the finalized amounts into the draft so reopening never silently changes them.
  doc.overrides = doc.published.chapters.map((chapter) => ({
    course: chapter.course, finalMinor: chapter.finalMinor,
  }));
  doc.status = 'draft';
  await doc.save();

  await recordFinanceAudit({
    actorType: actor ? 'admin' : 'system',
    actorId: actorIdOf(actor),
    action: 'statement.reopened',
    targetType: 'CreatorStatement',
    targetId: doc._id,
    oldState: { status: 'finalized', revision: doc.revision },
    newState: { status: 'draft' },
    relatedRef: period,
  });

  return buildAdminView(instructor, period, doc.toObject());
};

// Creator view: finalized months only, money plus anonymous member counts.
export const listPublishedForInstructor = async (instructorId) => {
  const docs = await CreatorStatement.find({ instructor: instructorId, published: { $ne: null } })
    .sort({ period: -1 })
    .lean();

  const payments = new Map();
  for (const doc of docs) {
    const payment = await computePaymentStatus(instructorId, doc.period);
    // Creators only learn whether and when they were paid, not the internal payout figures.
    payments.set(doc.period, { state: payment.state, paidAt: payment.paidAt });
  }

  return docs.map((doc) => ({
    period: doc.period,
    payment: payments.get(doc.period),
    periodLabel: periodLabel(doc.period),
    periodLabelAr: periodLabel(doc.period, true),
    currency: doc.currency || 'SAR',
    total: fromMinor(doc.published.finalTotalMinor),
    note: doc.published.note || '',
    finalizedAt: doc.published.finalizedAt,
    updated: doc.published.revision > 1,
    chapters: doc.published.chapters.map((chapter) => ({
      courseId: toId(chapter.course),
      title: chapter.courseTitleSnapshot,
      amount: fromMinor(chapter.finalMinor),
      enrolled: chapter.enrolledCount,
      reached: chapter.reachedCount,
      notYet: chapter.notYetCount,
    })),
  }));
};

// Admin-only drill-down: the member completions behind one chapter's amount in one month.
export const listChapterWins = async (instructorId, period, courseId) => {
  await findInstructor(instructorId);
  if (!mongoose.isValidObjectId(courseId)) throw new Error('Chapter not found.');
  const { start, end } = periodBounds(period);
  const members = await InstructorEarning.distinct('user', {
    instructor: instructorId, course: courseId, eligibilityAt: { $gte: start, $lt: end },
  });
  for (const memberId of members) await syncMemberShares(memberId);

  const earnings = await InstructorEarning.find({
    instructor: instructorId,
    course: courseId,
    eligibilityAt: { $gte: start, $lt: end },
    status: { $nin: ['pending_completion'] },
  })
    .populate('user', 'name email')
    .populate('financeTransaction', 'grossPaidMinor refundedMinor chargebackMinor paidAt')
    .sort({ eligibilityAt: 1 })
    .lean();

  return earnings.map((earning) => ({
    id: earning._id,
    kind: earning.kind || 'win',
    member: earning.kind === 'adjustment' ? 'Manual adjustment' : (earning.user?.name || 'Deleted member'),
    email: earning.kind === 'adjustment' ? earning.adjustmentReason : (earning.user?.email || ''),
    reachedAt: earning.eligibilityAt,
    paymentAmount: fromMinor(earning.financeTransaction?.grossPaidMinor || 0),
    paymentRefunded: fromMinor((earning.financeTransaction?.refundedMinor || 0) + (earning.financeTransaction?.chargebackMinor || 0)),
    paymentDate: earning.financeTransaction?.paidAt || null,
    enrolledChapters: earning.enrolledChaptersSnapshot || 1, // kept for older clients
    sharedChapters: earning.enrolledChaptersSnapshot || 1,
    share: fromMinor(earning.maxPotentialMinor),
    amount: fromMinor(['voided', 'reversed'].includes(earning.status) ? 0 : earning.eligibleMinor),
    paid: fromMinor(earning.paidMinor),
    status: earning.status,
    counted: !EXCLUDED_EARNING_STATUSES.includes(earning.status),
  }));
};

// Make a statement's edited amounts payable. Payouts are created from earnings, so an amount an
// admin raised on a statement is not paid until an earning backs it. This adds one adjustment
// earning per chapter for the part of the final amount that no earning covers yet. Amounts are
// worked out here, never taken from the browser. Running it again finds nothing left to cover.
export const createStatementAdjustments = async (instructorId, period, { reason = '' } = {}, actor = null) => {
  const instructor = await findInstructor(instructorId);
  const trimmedReason = String(reason || '').trim();
  if (trimmedReason.length < 5) throw new Error('Explain why this amount is being paid (at least 5 characters).');
  if (trimmedReason.length > 500) throw new Error('Keep the reason under 500 characters.');

  const doc = await CreatorStatement.findOne({ instructor: instructorId, period });
  const live = await computeChapters(instructorId, period);
  const chapters = doc?.status === 'finalized' ? doc.published.chapters : applyOverrides(live, doc?.overrides);
  const liveByCourse = new Map(live.map((chapter) => [toId(chapter.course), chapter.calculatedMinor]));
  const gaps = chapters
    .map((chapter) => ({ chapter, gapMinor: chapter.finalMinor - (liveByCourse.get(toId(chapter.course)) || 0) }))
    .filter(({ gapMinor }) => gapMinor > 0);
  if (gaps.length === 0) throw new Error('Every amount on this statement is already backed by earnings.');

  const { start } = periodBounds(period);
  for (const { chapter, gapMinor } of gaps) {
    const id = new mongoose.Types.ObjectId();
    await InstructorEarning.create({
      _id: id,
      kind: 'adjustment',
      adjustmentReason: trimmedReason,
      createdBy: actorIdOf(actor),
      instructor: instructorId,
      course: chapter.course,
      financeTransaction: id,
      grossBasisMinor: 0,
      maxPotentialMinor: gapMinor,
      eligibleMinor: gapMinor,
      allocationBpsSnapshot: FULL_BPS,
      shareBasisLocked: true,
      shareRule: SHARE_RULE,
      status: 'eligible',
      eligibilityAt: start,
    });
    await recordFinanceAudit({
      actorType: actor ? 'admin' : 'system',
      actorId: actorIdOf(actor),
      action: 'earning.adjustment_created',
      targetType: 'InstructorEarning',
      targetId: id,
      newState: { course: toId(chapter.course), amountMinor: gapMinor, period },
      reason: trimmedReason,
      relatedRef: period,
    });
  }

  const fresh = await CreatorStatement.findOne({ instructor: instructorId, period }).lean();
  return buildAdminView(instructor, period, fresh);
};

// Finalize every creator of a month that has something to report: revenue, or edits the admin
// saved. Creators with an empty month are skipped so nobody is emailed a zero statement in bulk.
// `expectedTotal` is the combined total the admin confirmed; if it no longer matches, nothing is finalized.
export const finalizeAllStatements = async (period, actor = null, { expectedTotal = null } = {}) => {
  if (!hasPeriodEnded(period)) {
    throw new Error('A statement can only be finalized after its month has ended.');
  }
  const { statements } = await listStatements(period);
  const candidates = statements.filter((statement) => (
    statement.status !== 'finalized' && (statement.finalTotal > 0 || statement.calculatedTotal > 0 || statement.hasEdits)
  ));
  const combinedMinor = candidates.reduce((acc, statement) => acc + toMinor(statement.finalTotal), 0);
  if (expectedTotal != null && toMinor(expectedTotal) !== combinedMinor) {
    throw new Error('The figures for this month changed since you opened it. Review it again before finalizing.');
  }

  const finalized = [];
  const failed = [];
  for (const statement of candidates) {
    try {
      await finalizeStatement(statement.instructorId, period, actor, { expectedTotal: statement.finalTotal });
      finalized.push(statement.instructorId);
    } catch (error) {
      failed.push({ instructorId: statement.instructorId, name: statement.name, error: error.message });
    }
  }
  return {
    finalized: finalized.length,
    failed,
    skippedEmpty: statements.filter((statement) => statement.status !== 'finalized').length - candidates.length,
    total: fromMinor(combinedMinor),
  };
};

// What is waiting for the admin across the whole finance flow, in the order the work is done:
// finalize statements, approve earnings, approve and pay payout batches.
export const getFinanceTodo = async () => {
  await syncOpenShares();
  const now = new Date();
  const currentPeriodStart = periodBounds(periodOf(now)).start;

  // 1. Ended months where a creator has revenue but no finalized statement, or a reopened one.
  const wins = await InstructorEarning.aggregate([
    {
      $match: {
        eligibilityAt: { $ne: null, $lt: currentPeriodStart },
        status: { $in: WIN_STATUSES.filter((status) => status !== 'on_hold') },
      },
    },
    {
      $group: {
        _id: {
          instructor: '$instructor',
          period: { $dateToString: { format: '%Y-%m', date: '$eligibilityAt', timezone: '+03:00' } },
        },
      },
    },
  ]);
  const statementDocs = await CreatorStatement.find({}).select('instructor period status published').lean();
  const finalizedKeys = new Set(
    statementDocs.filter((doc) => doc.status === 'finalized').map((doc) => `${toId(doc.instructor)}:${doc.period}`),
  );
  const waitingByPeriod = new Map();
  const addWaiting = (period, instructorId) => {
    if (!waitingByPeriod.has(period)) waitingByPeriod.set(period, new Set());
    waitingByPeriod.get(period).add(instructorId);
  };
  for (const row of wins) {
    const key = `${toId(row._id.instructor)}:${row._id.period}`;
    if (!finalizedKeys.has(key)) addWaiting(row._id.period, toId(row._id.instructor));
  }
  for (const doc of statementDocs) {
    if (doc.status === 'draft' && doc.published && hasPeriodEnded(doc.period, now)) {
      addWaiting(doc.period, toId(doc.instructor));
    }
  }
  const statementsToFinalize = [...waitingByPeriod.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([period, creators]) => ({ period, periodLabel: periodLabel(period), creators: creators.size }));

  // 2. Finalized statements whose calculation moved afterwards (refund, chargeback, hold).
  const statementsNeedingReview = [];
  const recentFinalized = statementDocs
    .filter((doc) => doc.status === 'finalized')
    .sort((a, b) => b.period.localeCompare(a.period))
    .slice(0, 60);
  for (const doc of recentFinalized) {
    const full = await CreatorStatement.findById(doc._id).lean();
    const live = await computeChapters(doc.instructor, doc.period);
    if (sumMinor(live, 'calculatedMinor') !== sumMinor(full.published.chapters, 'calculatedMinor')) {
      const instructor = await User.findById(doc.instructor).select('name').lean();
      statementsNeedingReview.push({
        period: doc.period, periodLabel: periodLabel(doc.period), instructorId: toId(doc.instructor), name: instructor?.name || '',
      });
    }
  }

  // 3. Earnings of ended months that can be approved for payout.
  const [approvable] = await InstructorEarning.aggregate([
    { $match: { status: 'eligible', eligibilityAt: { $ne: null, $lt: currentPeriodStart } } },
    { $group: { _id: null, count: { $sum: 1 }, totalMinor: { $sum: '$eligibleMinor' } } },
  ]);

  // 4. Approved earnings not yet in a payout batch, and batches waiting for approval or payment.
  const activeBatches = await PayoutBatch.find({
    status: { $in: ['draft', 'awaiting_approval', 'approved', 'processing_manually', 'partially_paid'] },
  }).select('status totalRemainingMinor earnings').lean();
  const batchedEarningIds = activeBatches.flatMap((batch) => batch.earnings || []);
  const [unbatched] = await InstructorEarning.aggregate([
    { $match: { status: 'approved_for_payout', _id: { $nin: batchedEarningIds } } },
    { $group: { _id: null, count: { $sum: 1 }, totalMinor: { $sum: { $subtract: ['$approvedMinor', '$paidMinor'] } } } },
  ]);
  const toApprove = activeBatches.filter((batch) => ['draft', 'awaiting_approval'].includes(batch.status));
  const toPay = activeBatches.filter((batch) => ['approved', 'processing_manually', 'partially_paid'].includes(batch.status));

  return {
    statementsToFinalize,
    statementsNeedingReview,
    earningsToApprove: { count: approvable?.count || 0, total: fromMinor(approvable?.totalMinor || 0) },
    earningsToBatch: { count: unbatched?.count || 0, total: fromMinor(unbatched?.totalMinor || 0) },
    batchesToApprove: { count: toApprove.length, total: fromMinor(toApprove.reduce((acc, b) => acc + (b.totalRemainingMinor || 0), 0)) },
    batchesToPay: { count: toPay.length, total: fromMinor(toPay.reduce((acc, b) => acc + (b.totalRemainingMinor || 0), 0)) },
  };
};
