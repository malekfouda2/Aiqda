import mongoose from 'mongoose';

// The instructor earning ledger. One row per win: a member completing 80% of a chapter, funded by
// the member's latest payment at that moment. Amounts integer minor units.
// An `adjustment` row is money an admin decided to pay a creator on top of the calculation (see
// statement.service.js). It has no member, payment or entitlement behind it; its
// `financeTransaction` holds its own id only so the unique index below never collides.
const isWin = function isWin() { return this.kind !== 'adjustment'; };

const instructorEarningSchema = new mongoose.Schema({
  kind: { type: String, enum: ['win', 'adjustment'], default: 'win' },
  adjustmentReason: { type: String, default: '' },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: isWin,
  },
  instructor: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  course: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Course',
    required: true,
  },
  financeTransaction: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'FinanceTransaction',
    required: isWin,
  },
  chapterEntitlement: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'ChapterEntitlement',
    required: isWin,
  },
  grossBasisMinor: { type: Number, required: true, default: 0 },
  poolCapBpsSnapshot: { type: Number, default: 3000 },
  allocationBpsSnapshot: { type: Number, default: 0 },
  maxPotentialMinor: { type: Number, required: true, default: 0 },
  eligibleMinor: { type: Number, default: 0 },
  approvedMinor: { type: Number, default: 0 },
  paidMinor: { type: Number, default: 0 },
  recoveryMinor: { type: Number, default: 0 },
  completionBpsAtEligibility: { type: Number, default: 0 },
  completedRequired: { type: Number, default: 0 },
  totalRequired: { type: Number, default: 0 },
  eligibilityAt: { type: Date, default: null },
  // Number of chapters sharing the payment's pool for this win, and whether that number is final
  // (it locks once the month of the win has ended). See shares.service.js. The field name is kept
  // from the earlier rule; it now holds chapters completed on the payment, not chapters enrolled.
  enrolledChaptersSnapshot: { type: Number, default: 1 },
  shareBasisLocked: { type: Boolean, default: false },
  // Which split rule produced the amount (see SHARE_RULE in shares.service.js).
  shareRule: { type: String, default: null },
  status: {
    type: String,
    enum: ['pending_completion', 'eligible', 'on_hold', 'approved_for_payout', 'partially_paid', 'paid', 'voided', 'reversed'],
    default: 'pending_completion',
  },
  holdReason: { type: String, default: '' },
  voidReason: { type: String, default: '' },
  payoutBatches: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'PayoutBatch',
  }],
}, { timestamps: true });

instructorEarningSchema.index({ financeTransaction: 1, course: 1, instructor: 1 }, { unique: true });
instructorEarningSchema.index({ instructor: 1, status: 1 });
instructorEarningSchema.index({ user: 1, course: 1, status: 1 });

export default mongoose.model('InstructorEarning', instructorEarningSchema);
