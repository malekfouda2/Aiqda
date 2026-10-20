import { Subscription, SubscriptionPackage } from './subscription.model.js';
import User from '../users/user.model.js';
import Payment from '../payments/payment.model.js';
import Course from '../courses/course.model.js';
import { refundSuccessfulPayment } from '../payments/payments.service.js';
import { getSubscriptionCurrency, normalizeCurrency } from '../payments/tap.service.js';
import { sendEmail } from '../../utils/email.js';
import { sendAdminNotificationEmail } from '../../utils/adminNotifications.js';
import {
  buildSubscriptionCancelledEmail,
  buildSubscriptionRequestReceivedEmail,
  buildSubscriptionRequestAdminNotificationEmail,
} from '../../utils/emailTemplates.js';
import { notify } from '../notifications/notify.js';
import { deleteUploadPathIfExists } from '../../utils/uploadPaths.js';

const BILLING_TERM_LABELS = {
  monthly: 'Monthly',
  six_months: '6 Months',
  annual: 'Annual',
};

const BILLING_TERM_ORDER = {
  monthly: 0,
  six_months: 1,
  annual: 2,
};

const VALID_BILLING_TERMS = Object.keys(BILLING_TERM_LABELS);
const DEFAULT_SIX_MONTH_DURATION_DAYS = 180;
const CURRENT_ACCESS_STATUSES = ['active', 'grace_period', 'cancel_scheduled'];
const DEFAULT_REFUND_WINDOW_HOURS = 24;

const PACKAGE_POPULATE = [
  { path: 'courses', select: 'title category' },
  {
    path: 'includedPackages',
    select: 'name purchaseMode billingOptions isActive includedPackages',
    populate: {
      path: 'includedPackages',
      select: 'name purchaseMode billingOptions isActive includedPackages',
      populate: {
        path: 'includedPackages',
        select: 'name purchaseMode billingOptions isActive',
      },
    },
  },
];

const toBoolean = (value, fallback = false) => {
  if (value === undefined || value === null) {
    return fallback;
  }

  if (typeof value === 'boolean') {
    return value;
  }

  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (['true', '1', 'yes', 'on'].includes(normalized)) {
      return true;
    }
    if (['false', '0', 'no', 'off'].includes(normalized)) {
      return false;
    }
  }

  return Boolean(value);
};

const toNullableNumber = (value) => {
  if (value === undefined || value === null || value === '') {
    return null;
  }

  const normalized = Number(value);
  return Number.isFinite(normalized) ? normalized : null;
};

const getRefundWindowHours = () => {
  const normalized = Number(process.env.PAYMENT_REFUND_WINDOW_HOURS || DEFAULT_REFUND_WINDOW_HOURS);
  return Number.isFinite(normalized) && normalized > 0 ? normalized : DEFAULT_REFUND_WINDOW_HOURS;
};

const getEffectiveBillingPrice = (option = {}) => {
  const basePrice = Number(option?.price);
  const salePrice = Number(option?.salePrice);

  if (
    Number.isFinite(basePrice)
    && Number.isFinite(salePrice)
    && salePrice > 0
    && salePrice < basePrice
  ) {
    return salePrice;
  }

  return basePrice;
};

const normalizePurchaseMode = (value = 'self_serve') => {
  if (typeof value !== 'string') {
    return 'self_serve';
  }

  return value === 'contact_only' ? 'contact_only' : 'self_serve';
};

const normalizePublicVisibility = (value = 'visible') => {
  if (typeof value !== 'string') {
    return 'visible';
  }

  const normalized = value.trim().toLowerCase();
  if (['visible', 'coming_soon', 'hidden'].includes(normalized)) {
    return normalized;
  }

  return 'visible';
};

const getActiveBillingOptions = (pkg = {}) => {
  if (!Array.isArray(pkg.billingOptions)) {
    return [];
  }

  return pkg.billingOptions
    .filter((option) => option && option.term && option.isActive !== false)
    .sort((a, b) => {
      const aRank = BILLING_TERM_ORDER[a.term] ?? Number.MAX_SAFE_INTEGER;
      const bRank = BILLING_TERM_ORDER[b.term] ?? Number.MAX_SAFE_INTEGER;
      return aRank - bRank;
    });
};

const ensureDefaultSixMonthOption = (billingOptions = []) => {
  const optionsByTerm = new Map(
    billingOptions
      .filter((option) => option?.term)
      .map((option) => [option.term, option])
  );

  const monthlyOption = optionsByTerm.get('monthly');
  if (monthlyOption && !optionsByTerm.has('six_months')) {
      optionsByTerm.set('six_months', {
        term: 'six_months',
        label: BILLING_TERM_LABELS.six_months,
        price: Number(monthlyOption.price) * 6,
        currency: monthlyOption.currency || 'SAR',
        durationDays: Number(monthlyOption.durationDays) > 0
          ? Number(monthlyOption.durationDays) * 6
          : DEFAULT_SIX_MONTH_DURATION_DAYS,
      isActive: true,
    });
  }

  return getActiveBillingOptions({ billingOptions: [...optionsByTerm.values()] });
};

const buildCurrentSubscriptionAccessQuery = (userId = null, now = new Date()) => ({
  ...(userId ? { user: userId } : {}),
  $or: [
    {
      status: 'active',
      endDate: { $gt: now },
    },
    {
      status: 'cancel_scheduled',
      endDate: { $gt: now },
    },
    {
      status: 'grace_period',
      gracePeriodEndsAt: { $gt: now },
    },
  ],
});

export const getBillingOptionForPackage = (pkg = {}, requestedTerm = null) => {
  const options = getActiveBillingOptions(pkg);
  if (options.length === 0) {
    return null;
  }

  if (requestedTerm) {
    const matchingOption = options.find((option) => option.term === requestedTerm);
    if (!matchingOption) {
      return null;
    }
    return matchingOption;
  }

  return options.find((option) => option.term === 'monthly') || options[0];
};

const normalizeBillingOptions = (packageData = {}, existingPackage = null) => {
  const fallbackCurrency = normalizeCurrency(
    packageData.currency
    ?? existingPackage?.currency
    ?? getSubscriptionCurrency()
  );

  if (Array.isArray(packageData.billingOptions)) {
    const optionsByTerm = new Map();

    for (const rawOption of packageData.billingOptions) {
      if (!rawOption || !rawOption.term) {
        continue;
      }

      const normalizedTerm = typeof rawOption.term === 'string'
        ? rawOption.term.trim().toLowerCase()
        : '';
      const term = VALID_BILLING_TERMS.includes(normalizedTerm) ? normalizedTerm : null;
      if (!term) {
        continue;
      }
      if (toBoolean(rawOption.isActive, true) === false) {
        continue;
      }

      const price = toNullableNumber(rawOption.price);
      const durationDays = Math.trunc(toNullableNumber(rawOption.durationDays) ?? 0);

      if (price === null || price <= 0) {
        throw new Error(`A valid ${term} price is required.`);
      }

      if (!Number.isInteger(durationDays) || durationDays < 1) {
        throw new Error(`A valid ${term} duration in days is required.`);
      }

      optionsByTerm.set(term, {
        term,
        label: typeof rawOption.label === 'string' && rawOption.label.trim()
          ? rawOption.label.trim()
          : BILLING_TERM_LABELS[term],
        price,
        currency: normalizeCurrency(rawOption.currency || fallbackCurrency),
        salePrice: (() => {
          const normalizedSalePrice = toNullableNumber(rawOption.salePrice);
          if (normalizedSalePrice === null) {
            return null;
          }

          if (normalizedSalePrice <= 0) {
            throw new Error(`A valid ${term} sale price must be greater than zero.`);
          }

          if (normalizedSalePrice >= price) {
            throw new Error(`The ${term} sale price must be lower than the base price.`);
          }

          return normalizedSalePrice;
        })(),
        durationDays,
        isActive: true,
      });
    }

    return ensureDefaultSixMonthOption([...optionsByTerm.values()]);
  }

  if (
    packageData.billingOptions === undefined
    && Array.isArray(existingPackage?.billingOptions)
    && existingPackage.billingOptions.length > 0
  ) {
    return ensureDefaultSixMonthOption(existingPackage.billingOptions
      .filter((option) => option && option.term && option.isActive !== false)
      .map((option) => ({
        term: option.term,
        label: option.label || BILLING_TERM_LABELS[option.term] || option.term,
        price: option.price,
        currency: normalizeCurrency(option.currency || existingPackage?.currency || fallbackCurrency),
        salePrice: option.salePrice ?? null,
        durationDays: option.durationDays,
        isActive: option.isActive !== false,
      })));
  }

  const legacyPrice = toNullableNumber(packageData.price ?? existingPackage?.price);
  if (legacyPrice === null || legacyPrice <= 0) {
    return [];
  }

  const legacyDuration = Math.trunc(
    toNullableNumber(packageData.durationDays ?? existingPackage?.durationDays) ?? 30
  );

  if (!Number.isInteger(legacyDuration) || legacyDuration < 1) {
    throw new Error('A valid duration in days is required.');
  }

  return ensureDefaultSixMonthOption([
    {
      term: 'monthly',
      label: BILLING_TERM_LABELS.monthly,
      price: legacyPrice,
      currency: fallbackCurrency,
      salePrice: null,
      durationDays: legacyDuration,
      isActive: true,
    },
  ]);
};

const buildPackagePayload = (packageData = {}, existingPackage = null) => {
  const purchaseMode = normalizePurchaseMode(
    packageData.purchaseMode ?? existingPackage?.purchaseMode
  );
  const billingOptions = normalizeBillingOptions(packageData, existingPackage);

  if (purchaseMode === 'self_serve' && billingOptions.length === 0) {
    throw new Error('At least one active billing option is required for self-serve packages.');
  }

  const defaultBillingOption = getBillingOptionForPackage({ billingOptions });
  const includedPackages = [...new Set(
    (packageData.includedPackages ?? existingPackage?.includedPackages ?? [])
      .map((value) => value?._id?.toString?.() || value?.toString?.() || '')
      .filter(Boolean)
  )];

  const payload = {
    name: typeof packageData.name === 'string' ? packageData.name.trim() : existingPackage?.name,
    nameAr: typeof packageData.nameAr === 'string' ? packageData.nameAr.trim() : (existingPackage?.nameAr || ''),
    currency: defaultBillingOption?.currency || normalizeCurrency(
      packageData.currency
      ?? existingPackage?.currency
      ?? getSubscriptionCurrency()
    ),
    price: defaultBillingOption ? getEffectiveBillingPrice(defaultBillingOption) : null,
    billingOptions,
    scheduleDuration: typeof packageData.scheduleDuration === 'string'
      ? packageData.scheduleDuration.trim()
      : existingPackage?.scheduleDuration,
    scheduleDurationAr: typeof packageData.scheduleDurationAr === 'string'
      ? packageData.scheduleDurationAr.trim()
      : (existingPackage?.scheduleDurationAr || ''),
    durationDays: defaultBillingOption?.durationDays ?? null,
    learningMode: typeof packageData.learningMode === 'string'
      ? packageData.learningMode.trim()
      : existingPackage?.learningMode,
    learningModeAr: typeof packageData.learningModeAr === 'string'
      ? packageData.learningModeAr.trim()
      : (existingPackage?.learningModeAr || ''),
    focus: typeof packageData.focus === 'string' ? packageData.focus.trim() : existingPackage?.focus,
    focusAr: typeof packageData.focusAr === 'string'
      ? packageData.focusAr.trim()
      : (existingPackage?.focusAr || ''),
    courses: packageData.courses ?? existingPackage?.courses ?? [],
    softwareExposure: packageData.softwareExposure ?? existingPackage?.softwareExposure ?? [],
    outcome: typeof packageData.outcome === 'string' ? packageData.outcome.trim() : existingPackage?.outcome,
    outcomeAr: typeof packageData.outcomeAr === 'string'
      ? packageData.outcomeAr.trim()
      : (existingPackage?.outcomeAr || ''),
    purchaseMode,
    publicVisibility: normalizePublicVisibility(
      packageData.publicVisibility ?? existingPackage?.publicVisibility
    ),
    includedPackages,
    isActive: toBoolean(packageData.isActive, existingPackage?.isActive ?? true),
  };

  if (!payload.name) {
    throw new Error('Package name is required');
  }

  if (!payload.scheduleDuration) {
    throw new Error('Schedule / duration is required');
  }

  if (!payload.learningMode) {
    throw new Error('Learning mode is required');
  }

  if (!payload.focus) {
    throw new Error('Focus is required');
  }

  if (!payload.outcome) {
    throw new Error('Outcome is required');
  }

  return payload;
};

const populatePackageQuery = (query) => {
  for (const populateStep of PACKAGE_POPULATE) {
    query.populate(populateStep);
  }

  return query;
};

const populateSubscriptionQuery = (query) => (
  query.populate({
    path: 'package',
    populate: PACKAGE_POPULATE,
  })
);

const getPackageSortValue = (pkg) => {
  if (pkg.purchaseMode === 'contact_only') {
    return Number.MAX_SAFE_INTEGER;
  }

  const preferredOption = getBillingOptionForPackage(pkg);
  if (preferredOption) {
    return getEffectiveBillingPrice(preferredOption);
  }

  return Number.MAX_SAFE_INTEGER - 1;
};

const normalizeBillingTerm = (pkg, requestedTerm = null) => {
  const term = typeof requestedTerm === 'string' ? requestedTerm.trim().toLowerCase() : '';
  if (!term) {
    return getBillingOptionForPackage(pkg)?.term || null;
  }

  if (!VALID_BILLING_TERMS.includes(term)) {
    throw new Error('Please select a valid billing term.');
  }

  return term;
};

export const resolveAccessiblePackageIds = async (rootPackageId) => {
  const visited = new Set();
  let queue = [rootPackageId.toString()];

  while (queue.length > 0) {
    const batch = queue.filter((id) => !visited.has(id));
    if (batch.length === 0) {
      break;
    }

    batch.forEach((id) => visited.add(id));

    const packages = await SubscriptionPackage.find({ _id: { $in: batch } })
      .select('includedPackages')
      .lean();

    queue = packages.flatMap((pkg) => (
      (pkg.includedPackages || []).map((id) => id.toString())
    ));
  }

  return [...visited];
};

// Packages whose access tree (directly or through included tiers) covers the course.
export const getPackageIdsGrantingCourse = async (courseId) => {
  const normalizedCourseId = courseId.toString();
  const packages = await SubscriptionPackage.find().select('courses includedPackages').lean();
  const packagesById = new Map(packages.map((pkg) => [pkg._id.toString(), pkg]));

  const grantsCourse = (packageId, visited = new Set()) => {
    if (visited.has(packageId)) {
      return false;
    }
    visited.add(packageId);

    const pkg = packagesById.get(packageId);
    if (!pkg) {
      return false;
    }

    return (pkg.courses || []).some((id) => id.toString() === normalizedCourseId)
      || (pkg.includedPackages || []).some((id) => grantsCourse(id.toString(), visited));
  };

  return packages
    .map((pkg) => pkg._id.toString())
    .filter((packageId) => grantsCourse(packageId));
};

export const getSubscriptionAccessContext = async (userId, courseId = null) => {
  const subscription = await Subscription.findOne(
    buildCurrentSubscriptionAccessQuery(userId, new Date())
  ).populate({
    path: 'package',
    select: 'name courses includedPackages purchaseMode'
  });

  if (!subscription?.package) {
    return {
      hasActiveSubscription: false,
      hasCourseAccess: false,
      subscription: null,
      accessiblePackageIds: [],
      accessibleCourseIds: [],
    };
  }

  const accessiblePackageIds = await resolveAccessiblePackageIds(subscription.package._id);
  const accessiblePackages = await SubscriptionPackage.find({
    _id: { $in: accessiblePackageIds }
  }).select('courses');

  const accessibleCourseIds = [...new Set(
    accessiblePackages.flatMap((pkg) => (
      (pkg.courses || []).map((courseIdValue) => courseIdValue.toString())
    ))
  )];

  return {
    hasActiveSubscription: true,
    hasCourseAccess: courseId ? accessibleCourseIds.includes(courseId.toString()) : true,
    subscription,
    accessiblePackageIds,
    accessibleCourseIds,
  };
};

export const createPackage = async (packageData) => {
  const payload = buildPackagePayload(packageData);
  const pkg = new SubscriptionPackage(payload);

  if (payload.includedPackages.includes(pkg._id.toString())) {
    throw new Error('A package cannot include itself.');
  }

  await pkg.save();
  return getPackageById(pkg._id);
};

export const getAllPackages = async (activeOnly = false) => {
  const query = activeOnly ? { isActive: true } : {};
  const packages = await populatePackageQuery(
    SubscriptionPackage.find(query)
  );

  return packages.sort((a, b) => {
    const sortDiff = getPackageSortValue(a) - getPackageSortValue(b);
    if (sortDiff !== 0) {
      return sortDiff;
    }

    return a.name.localeCompare(b.name);
  });
};

export const getPackageById = async (packageId) => {
  const pkg = await populatePackageQuery(
    SubscriptionPackage.findById(packageId)
  );

  if (!pkg) {
    throw new Error('Package not found');
  }

  return pkg;
};

export const updatePackage = async (packageId, updates) => {
  const existingPackage = await SubscriptionPackage.findById(packageId);
  if (!existingPackage) {
    throw new Error('Package not found');
  }

  // courseChanges carries only the chapters this edit added or removed, so a form
  // opened earlier cannot overwrite tiers that were set on chapters since then.
  const hasCourseChanges = updates.courseChanges && typeof updates.courseChanges === 'object';
  const toIds = (value) => (Array.isArray(value) ? value : []).map((id) => id?.toString?.() || '').filter(Boolean);
  const currentCourseIds = toIds(existingPackage.courses);
  const addedCourseIds = hasCourseChanges ? toIds(updates.courseChanges.add) : [];
  const removedCourseIds = hasCourseChanges
    ? toIds(updates.courseChanges.remove)
    : (Array.isArray(updates.courses)
      ? currentCourseIds.filter((id) => !toIds(updates.courses).includes(id))
      : []);

  if (removedCourseIds.length > 0) {
    const stillTiered = toIds(await SubscriptionPackage.find({
      _id: { $ne: existingPackage._id },
      courses: { $in: removedCourseIds },
    }).distinct('courses'));
    const orphaned = await Course.find({
      _id: { $in: removedCourseIds.filter((id) => !stillTiered.includes(id)) },
      isPublished: true,
    }).select('title').lean();

    if (orphaned.length > 0) {
      throw new Error(
        `Published chapters must stay in at least one tier: ${orphaned.map((course) => course.title).join(', ')}.`
      );
    }
  }

  const payload = buildPackagePayload(
    hasCourseChanges ? { ...updates, courses: undefined } : updates,
    existingPackage
  );
  if (payload.includedPackages.includes(packageId.toString())) {
    throw new Error('A package cannot include itself.');
  }

  if (hasCourseChanges) {
    delete payload.courses;
  }

  Object.assign(existingPackage, payload);
  await existingPackage.save();

  if (hasCourseChanges) {
    if (removedCourseIds.length > 0) {
      await SubscriptionPackage.updateOne(
        { _id: existingPackage._id },
        { $pull: { courses: { $in: removedCourseIds } } }
      );
    }
    if (addedCourseIds.length > 0) {
      await SubscriptionPackage.updateOne(
        { _id: existingPackage._id },
        { $addToSet: { courses: { $each: addedCourseIds } } }
      );
    }
  }

  return getPackageById(existingPackage._id);
};

export const requestSubscription = async (userId, packageId, billingTermInput) => {
  const pkg = await SubscriptionPackage.findById(packageId);
  if (!pkg || !pkg.isActive) {
    throw new Error('Invalid or inactive package');
  }

  if (pkg.publicVisibility === 'hidden') {
    throw new Error('This package is currently unavailable.');
  }

  if (pkg.publicVisibility === 'coming_soon') {
    throw new Error('This package is coming soon and is not open for subscriptions yet.');
  }

  if (pkg.purchaseMode === 'contact_only') {
    throw new Error('This package is available through appointment or direct contact only.');
  }

  const billingTerm = normalizeBillingTerm(pkg, billingTermInput);
  const billingOption = getBillingOptionForPackage(pkg, billingTerm);

  if (!billingOption) {
    throw new Error('The selected billing term is not available for this package.');
  }

  const existingActive = await Subscription.findOne({
    ...buildCurrentSubscriptionAccessQuery(userId, new Date()),
  });

  if (existingActive) {
    throw new Error('You already have a current subscription in progress');
  }

  const existingPending = await Subscription.findOne({
    user: userId,
    status: 'pending'
  });

  if (existingPending) {
    throw new Error('You already have a pending subscription awaiting checkout');
  }

  const subscription = new Subscription({
    user: userId,
    package: packageId,
    status: 'pending',
    billingTerm: billingOption.term,
    priceAtPurchase: getEffectiveBillingPrice(billingOption),
    currency: normalizeCurrency(billingOption.currency || pkg.currency || getSubscriptionCurrency()),
    durationDaysSnapshot: billingOption.durationDays,
    purchaseModeSnapshot: pkg.purchaseMode,
  });

  await subscription.save();
  const populatedSubscription = await populateSubscriptionQuery(
    Subscription.findById(subscription._id)
  );
  const user = await User.findById(userId).select('name email');
  const billingLabel = billingOption.label || BILLING_TERM_LABELS[billingOption.term] || billingOption.term;

  if (user?.email) {
    const memberEmail = buildSubscriptionRequestReceivedEmail({
      recipientName: user.name,
      packageName: pkg.name,
      billingLabel,
      amount: subscription.priceAtPurchase,
      currency: subscription.currency,
    });

    try {
      await sendEmail({
        to: user.email,
        subject: memberEmail.subject,
        text: memberEmail.text,
        html: memberEmail.html,
      });
    } catch (error) {
      console.error('Failed to send subscription request acknowledgement email:', error.message);
    }

    const adminNotificationEmail = buildSubscriptionRequestAdminNotificationEmail({
      recipientName: user.name,
      recipientEmail: user.email,
      packageName: pkg.name,
      billingLabel,
      amount: subscription.priceAtPurchase,
      currency: subscription.currency,
    });

    try {
      await sendAdminNotificationEmail({
        replyTo: user.email,
        subject: adminNotificationEmail.subject,
        text: adminNotificationEmail.text,
        html: adminNotificationEmail.html,
      });
    } catch (error) {
      console.error('Failed to send subscription request admin notification email:', error.message);
    }

    await notify.admins({
      type: 'subscription.requested',
      title: 'New subscription request',
      titleAr: 'طلب اشتراك جديد',
      message: `${user.name} requested "${pkg.name}" (${billingLabel}).`,
      messageAr: `${user.name} طلب "${pkg.nameAr || pkg.name}" (${billingLabel}).`,
      link: '/admin/subscriptions',
      metadata: { subscriptionId: subscription._id },
    });
  }

  return populatedSubscription;
};

export const getUserSubscriptions = async (userId) => {
  return populateSubscriptionQuery(
    Subscription.find({ user: userId }).sort({ createdAt: -1 })
  );
};

export const getActiveSubscription = async (userId) => {
  return populateSubscriptionQuery(
    Subscription.findOne(buildCurrentSubscriptionAccessQuery(userId, new Date()))
  );
};

export const getAllSubscriptions = async (status) => {
  const query = status ? { status } : {};
  return populateSubscriptionQuery(
    Subscription.find(query)
      .populate('user', 'name email')
      .sort({ createdAt: -1 })
  );
};

export const updateAutoRenewPreference = async (subscriptionId, requester, enabledInput) => {
  const requesterId = typeof requester === 'string' ? requester : requester?.id;
  const requesterRole = typeof requester === 'object' ? requester?.role : null;
  const enabled = toBoolean(enabledInput, null);

  if (enabled !== true && enabled !== false) {
    throw new Error('A valid auto-renew preference is required.');
  }

  const subscription = await populateSubscriptionQuery(
    Subscription.findById(subscriptionId).populate('user', 'name email')
  );

  if (!subscription) {
    throw new Error('Subscription not found');
  }

  if (requesterRole !== 'admin' && subscription.user?._id?.toString() !== requesterId) {
    throw new Error('Access denied. Insufficient permissions.');
  }

  if (!CURRENT_ACCESS_STATUSES.includes(subscription.status)) {
    throw new Error('Only current subscriptions can change auto-renew.');
  }

  const accessCutoff = subscription.status === 'grace_period'
    ? subscription.gracePeriodEndsAt
    : subscription.endDate;

  if (!accessCutoff || accessCutoff <= new Date()) {
    throw new Error('Only current subscriptions can change auto-renew.');
  }

  if (enabled) {
    const billingUser = await User.findById(subscription.user?._id || subscription.user)
      .select('tapCustomerId tapCardId tapPaymentAgreementId');

    if (!billingUser?.tapCustomerId || !billingUser?.tapCardId || !billingUser?.tapPaymentAgreementId) {
      throw new Error('No saved payment method is available yet for automatic renewals.');
    }

    subscription.autoRenewEnabled = true;
    subscription.autoRenewDisabledAt = null;
    subscription.autoRenewDisabledReason = null;
    subscription.nextRenewalRetryAt = null;
    subscription.renewalFailureReason = null;
    subscription.renewalFailureCount = 0;
  } else {
    subscription.autoRenewEnabled = false;
    subscription.autoRenewDisabledAt = new Date();
    subscription.autoRenewDisabledReason = requesterRole === 'admin' ? 'admin' : 'member';
  }

  await subscription.save();
  return populateSubscriptionQuery(
    Subscription.findById(subscription._id).populate('user', 'name email')
  );
};

const findLatestCurrentCyclePayment = async (subscriptionId) => (
  Payment.findOne({
    subscription: subscriptionId,
    status: { $in: ['approved', 'captured'] },
    paymentType: { $in: ['initial', 'recovery'] },
  }).sort({ createdAt: -1 })
);

export const cancelSubscription = async (subscriptionId) => {
  const subscription = await Subscription.findById(subscriptionId)
    .populate('package')
    .populate('user', 'name email');

  if (!subscription) {
    throw new Error('Subscription not found');
  }

  const now = new Date();
  const latestPayment = await findLatestCurrentCyclePayment(subscription._id);
  const paymentWithinRefundWindow = Boolean(
    latestPayment?.createdAt
    && (now.getTime() - new Date(latestPayment.createdAt).getTime()) <= (getRefundWindowHours() * 60 * 60 * 1000)
    && latestPayment.refundStatus !== 'refunded'
  );

  let refundedNow = false;
  if (paymentWithinRefundWindow) {
    await refundSuccessfulPayment(latestPayment._id, {
      reason: 'Subscription cancelled within refund window.',
    });
    refundedNow = true;
  }

  subscription.status = refundedNow ? 'cancelled' : 'cancel_scheduled';
  subscription.autoRenewEnabled = false;
  subscription.autoRenewDisabledAt = now;
  subscription.autoRenewDisabledReason = 'admin';
  subscription.nextRenewalRetryAt = null;
  subscription.gracePeriodEndsAt = null;
  subscription.cancelScheduledAt = now;
  subscription.cancelReason = refundedNow ? 'refunded' : 'admin';
  subscription.cancelEffectiveAt = refundedNow
    ? now
    : (subscription.endDate || now);
  if (refundedNow) {
    subscription.endDate = now;
  }
  await subscription.save();

  if (subscription.user?.email) {
    const emailTemplate = buildSubscriptionCancelledEmail({
      recipientName: subscription.user.name,
      packageName: subscription.package?.name || 'your subscription',
      endDate: refundedNow ? null : (subscription.endDate?.toLocaleDateString() || null),
      checkoutUrl: process.env.FRONTEND_URL
        ? `${process.env.FRONTEND_URL.replace(/\/$/, '')}/dashboard/subscription`
        : null,
    });

    try {
      await sendEmail({
        to: subscription.user.email,
        subject: emailTemplate.subject,
        text: emailTemplate.text,
        html: emailTemplate.html,
      });
    } catch (error) {
      console.error('Failed to send subscription cancellation email:', error.message);
    }
  }

  const cancelPkgName = subscription.package?.name || 'Your subscription';
  const cancelPkgNameAr = subscription.package?.nameAr || subscription.package?.name || 'اشتراكك';
  await notify.user(subscription.user?._id || subscription.user, {
    type: 'subscription.cancelled',
    title: 'Your subscription was cancelled',
    titleAr: 'تم إلغاء اشتراكك',
    message: refundedNow
      ? `"${cancelPkgName}" was cancelled and refunded.`
      : `"${cancelPkgName}" is cancelled. Access continues until the end of your billing period.`,
    messageAr: refundedNow
      ? `تم إلغاء "${cancelPkgNameAr}" واسترداد المبلغ.`
      : `تم إلغاء "${cancelPkgNameAr}". يستمر وصولك حتى نهاية فترة الفوترة.`,
    link: '/dashboard/subscription',
    metadata: { subscriptionId: subscription._id },
  });

  return subscription;
};

export const removeSubscription = async (subscriptionId) => {
  const subscription = await Subscription.findById(subscriptionId);
  if (!subscription) {
    throw new Error('Subscription not found');
  }

  const relatedPayments = await Payment.find({ subscription: subscriptionId }).select('proofFile');
  await Payment.deleteMany({ subscription: subscriptionId });
  await subscription.deleteOne();

  await Promise.allSettled(
    relatedPayments.map((payment) => deleteUploadPathIfExists(payment.proofFile))
  );

  return subscription;
};

export const checkSubscriptionAccess = async (userId, courseId = null) => {
  const accessContext = await getSubscriptionAccessContext(userId, courseId);
  return courseId ? accessContext.hasCourseAccess : accessContext.hasActiveSubscription;
};
