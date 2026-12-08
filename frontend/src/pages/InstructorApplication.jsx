import { useState, useRef } from 'react';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import axios from 'axios';
import CreatorAgreementModal from '../components/CreatorAgreementModal';
import { useLocale } from '../i18n/useLocale';
import { trackPublicAnalyticsEvent } from '../utils/analytics';

const COUNTRY_CODES = [
  { code: '+1', en: 'US/CA', ar: 'الولايات المتحدة/كندا' },
  { code: '+44', en: 'UK', ar: 'المملكة المتحدة' },
  { code: '+966', en: 'Saudi Arabia', ar: 'السعودية' },
  { code: '+971', en: 'UAE', ar: 'الإمارات' },
  { code: '+20', en: 'Egypt', ar: 'مصر' },
  { code: '+91', en: 'India', ar: 'الهند' },
  { code: '+61', en: 'Australia', ar: 'أستراليا' },
  { code: '+49', en: 'Germany', ar: 'ألمانيا' },
  { code: '+33', en: 'France', ar: 'فرنسا' },
  { code: '+81', en: 'Japan', ar: 'اليابان' },
  { code: '+86', en: 'China', ar: 'الصين' },
  { code: '+82', en: 'South Korea', ar: 'كوريا الجنوبية' },
  { code: '+55', en: 'Brazil', ar: 'البرازيل' },
  { code: '+52', en: 'Mexico', ar: 'المكسيك' },
  { code: '+34', en: 'Spain', ar: 'إسبانيا' },
  { code: '+39', en: 'Italy', ar: 'إيطاليا' },
  { code: '+90', en: 'Turkey', ar: 'تركيا' },
  { code: '+62', en: 'Indonesia', ar: 'إندونيسيا' },
  { code: '+60', en: 'Malaysia', ar: 'ماليزيا' },
  { code: '+65', en: 'Singapore', ar: 'سنغافورة' },
];

const STEP_IDS = [1, 2, 3, 4, 5];

// Option values are submitted as-is (English) so stored applications stay
// consistent for admin review; only the displayed label is localized.
const SPECIALIZATIONS = [
  { value: '2D', en: '2D', ar: 'ثنائي الأبعاد (2D)' },
  { value: '3D', en: '3D', ar: 'ثلاثي الأبعاد (3D)' },
  { value: 'Storyboarding for Animation', en: 'Storyboarding for Animation', ar: 'القصص المصورة للرسوم المتحركة' },
  { value: 'Stop Motion', en: 'Stop Motion', ar: 'التحريك بإيقاف الحركة (Stop Motion)' },
  { value: 'Other', en: 'Other', ar: 'أخرى' },
];

const EDUCATION_LEVELS = [
  { value: 'Bachelor Degree', en: 'Bachelor Degree', ar: 'بكالوريوس' },
  { value: 'Masters Degree', en: 'Masters Degree', ar: 'ماجستير' },
  { value: 'PhD', en: 'PhD', ar: 'دكتوراه' },
  { value: 'Other', en: 'Other', ar: 'أخرى' },
];

const HEAR_ABOUT_US_OPTIONS = [
  { value: 'Instagram', en: 'Instagram', ar: 'إنستغرام' },
  { value: 'TikTok', en: 'TikTok', ar: 'تيك توك' },
  { value: 'YouTube', en: 'YouTube', ar: 'يوتيوب' },
  { value: 'LinkedIn', en: 'LinkedIn', ar: 'لينكدإن' },
  { value: 'X (Twitter)', en: 'X (Twitter)', ar: 'إكس (تويتر)' },
  { value: 'Facebook', en: 'Facebook', ar: 'فيسبوك' },
  { value: 'Search Engine (Google)', en: 'Search Engine (Google)', ar: 'محرك بحث (جوجل)' },
  { value: 'Friend or Colleague', en: 'Friend or Colleague', ar: 'صديق أو زميل' },
  { value: 'Event or Workshop', en: 'Event or Workshop', ar: 'فعالية أو ورشة عمل' },
  { value: 'Other', en: 'Other', ar: 'أخرى' },
];

const COPY = {
  en: {
    steps: { 1: 'Personal Info', 2: 'Education', 3: 'Professional', 4: 'Teaching', 5: 'Availability' },
    title: 'Creator Application',
    subtitle: 'Join our team of expert animation creators',
    stepOf: (n) => `Step ${n} of 5`,
    back: 'Back',
    next: 'Next',
    submit: 'Submit Application',
    submitting: 'Submitting...',
    haveAccount: 'Already have an account?',
    signIn: 'Sign in',
    successTitle: 'Application Submitted!',
    successBody: (brand) => `Thank you for applying to be a creator at ${brand}. We'll review your application and get back to you soon.`,
    backHome: 'Back to Home',
    genericError: 'Something went wrong. Please try again.',
    fileTypeError: (exts) => `Please upload one of the supported file types: ${exts}.`,
    fileSizeError: 'Please upload a file smaller than 10 MB.',
    email: 'Email Address *',
    emailPh: 'you@example.com',
    fullName: 'Full Name *',
    fullNamePh: 'John Doe',
    nationality: 'Nationality *',
    nationalityPh: 'e.g. American',
    country: 'Country *',
    countryPh: 'e.g. United States',
    city: 'City *',
    cityPh: 'e.g. New York',
    phone: 'Phone Number *',
    phonePh: '555 123 4567',
    educationLevel: 'Level of Education *',
    selectLevel: 'Select level',
    fieldOfStudy: 'Field of Study *',
    fieldOfStudyPh: 'e.g. Animation, Fine Arts',
    yearsOfExperience: 'Years of Experience in Animation or Related Field *',
    yearsOfExperiencePh: 'e.g. 5 years',
    specialization: 'Specialization * (select all that apply)',
    previousTeaching: 'Previous Teaching or Mentorship Experience',
    previousTeachingPh: 'Describe any relevant teaching or mentoring experience...',
    software: 'Software Proficiency *',
    softwarePh: 'e.g. Maya, Blender, After Effects, Toon Boom',
    institutions: "Institutions, Studios or Projects You've Worked With",
    institutionsPh: 'List institutions, studios, or projects...',
    notableWorks: 'Notable Works, Productions or Publications',
    notableWorksPh: 'List any notable works or publications...',
    website: 'Website or Portfolio Link',
    cv: 'Upload CV/Resume * (PDF, DOC, DOCX)',
    cvCta: 'Click to upload your CV/Resume',
    cvHint: 'PDF, DOC, or DOCX (max 10MB)',
    removeFile: 'Remove file',
    teachingStyle: 'Describe Your Teaching Style or Philosophy *',
    teachingStylePh: 'Tell us about how you approach teaching and engaging members...',
    guidance: 'How Do You Guide Members Toward Completing a Final Project? *',
    guidancePh: 'Describe your approach to mentoring members through project completion...',
    materials: 'Do You Have Existing Chapter Structure or Materials?',
    materialsPh: 'Describe any existing chapter structures, syllabi, or materials you have...',
    attachFile: 'Attach file',
    optional: '(optional)',
    materialsHint: 'PDF, DOC, DOCX, JPG, or PNG (max 10MB)',
    schedule: 'Preferred Teaching Schedule - Days & Times *',
    schedulePh: 'e.g. Weekdays 6-9 PM EST, Saturdays 10 AM - 2 PM...',
    startDate: 'Earliest Starting Date *',
    hearAboutUs: 'How did you hear about us? *',
    selectOption: 'Select an option',
    comments: 'Additional Comments or Questions',
    commentsPh: "Anything else you'd like us to know...",
    errors: {
      emailRequired: 'Email is required',
      emailInvalid: 'Enter a valid email',
      fullName: 'Full name is required',
      nationality: 'Nationality is required',
      country: 'Country is required',
      city: 'City is required',
      phoneNumber: 'Phone number is required',
      educationLevel: 'Level of education is required',
      fieldOfStudy: 'Field of study is required',
      yearsOfExperience: 'Years of experience is required',
      specialization: 'Select at least one specialization',
      softwareProficiency: 'Software proficiency is required',
      cvFile: 'CV/Resume is required',
      teachingStyle: 'Teaching style is required',
      studentGuidance: 'This field is required',
      preferredSchedule: 'Preferred schedule is required',
      earliestStartDate: 'Earliest start date is required',
      hearAboutUs: 'Please tell us how you heard about us',
    },
  },
  ar: {
    steps: { 1: 'المعلومات الشخصية', 2: 'التعليم', 3: 'الخبرة المهنية', 4: 'أسلوب التدريس', 5: 'التوفر' },
    title: 'طلب الانضمام كصانع محتوى',
    subtitle: 'انضم إلى فريقنا من صنّاع محتوى الرسوم المتحركة المحترفين',
    stepOf: (n) => `الخطوة ${n} من 5`,
    back: 'السابق',
    next: 'التالي',
    submit: 'إرسال الطلب',
    submitting: 'جارٍ الإرسال...',
    haveAccount: 'لديك حساب بالفعل؟',
    signIn: 'تسجيل الدخول',
    successTitle: 'تم إرسال طلبك!',
    successBody: (brand) => `شكرًا لتقديمك طلب الانضمام كصانع محتوى في ${brand}. سنراجع طلبك ونتواصل معك قريبًا.`,
    backHome: 'العودة إلى الرئيسية',
    genericError: 'حدث خطأ ما. يرجى المحاولة مرة أخرى.',
    fileTypeError: (exts) => `يرجى رفع ملف بإحدى الصيغ المدعومة: ${exts}.`,
    fileSizeError: 'يرجى رفع ملف أصغر من 10 ميغابايت.',
    email: 'البريد الإلكتروني *',
    emailPh: 'you@example.com',
    fullName: 'الاسم الكامل *',
    fullNamePh: 'مثال: محمد أحمد',
    nationality: 'الجنسية *',
    nationalityPh: 'مثال: سعودي',
    country: 'الدولة *',
    countryPh: 'مثال: المملكة العربية السعودية',
    city: 'المدينة *',
    cityPh: 'مثال: الرياض',
    phone: 'رقم الهاتف *',
    phonePh: '5X XXX XXXX',
    educationLevel: 'المستوى التعليمي *',
    selectLevel: 'اختر المستوى',
    fieldOfStudy: 'مجال الدراسة *',
    fieldOfStudyPh: 'مثال: الرسوم المتحركة، الفنون الجميلة',
    yearsOfExperience: 'سنوات الخبرة في الرسوم المتحركة أو مجال ذي صلة *',
    yearsOfExperiencePh: 'مثال: 5 سنوات',
    specialization: 'التخصص * (اختر كل ما ينطبق)',
    previousTeaching: 'خبرة سابقة في التدريس أو الإرشاد',
    previousTeachingPh: 'صف أي خبرة ذات صلة في التدريس أو الإرشاد...',
    software: 'البرامج التي تتقنها *',
    softwarePh: 'مثال: Maya، Blender، After Effects، Toon Boom',
    institutions: 'المؤسسات أو الاستوديوهات أو المشاريع التي عملت معها',
    institutionsPh: 'اذكر المؤسسات أو الاستوديوهات أو المشاريع...',
    notableWorks: 'أبرز الأعمال أو الإنتاجات أو المنشورات',
    notableWorksPh: 'اذكر أبرز أعمالك أو منشوراتك...',
    website: 'رابط الموقع أو معرض الأعمال',
    cv: 'ارفع سيرتك الذاتية * (PDF، DOC، DOCX)',
    cvCta: 'اضغط لرفع سيرتك الذاتية',
    cvHint: 'PDF أو DOC أو DOCX (بحد أقصى 10 ميغابايت)',
    removeFile: 'إزالة الملف',
    teachingStyle: 'صف أسلوبك أو فلسفتك في التدريس *',
    teachingStylePh: 'أخبرنا كيف تقدّم المحتوى وتتفاعل مع الأعضاء...',
    guidance: 'كيف ترشد الأعضاء لإنجاز مشروع نهائي؟ *',
    guidancePh: 'صف أسلوبك في إرشاد الأعضاء حتى إكمال المشروع...',
    materials: 'هل لديك هيكل فصل أو مواد جاهزة؟',
    materialsPh: 'صف أي هيكل فصول أو خطط أو مواد متوفرة لديك...',
    attachFile: 'إرفاق ملف',
    optional: '(اختياري)',
    materialsHint: 'PDF أو DOC أو DOCX أو JPG أو PNG (بحد أقصى 10 ميغابايت)',
    schedule: 'الجدول المفضل للتدريس - الأيام والأوقات *',
    schedulePh: 'مثال: أيام الأسبوع 6-9 مساءً، السبت 10 صباحًا - 2 ظهرًا...',
    startDate: 'أقرب تاريخ للبدء *',
    hearAboutUs: 'كيف عرفت عنا؟ *',
    selectOption: 'اختر خيارًا',
    comments: 'تعليقات أو أسئلة إضافية',
    commentsPh: 'أي شيء آخر تود أن نعرفه...',
    errors: {
      emailRequired: 'البريد الإلكتروني مطلوب',
      emailInvalid: 'أدخل بريدًا إلكترونيًا صحيحًا',
      fullName: 'الاسم الكامل مطلوب',
      nationality: 'الجنسية مطلوبة',
      country: 'الدولة مطلوبة',
      city: 'المدينة مطلوبة',
      phoneNumber: 'رقم الهاتف مطلوب',
      educationLevel: 'المستوى التعليمي مطلوب',
      fieldOfStudy: 'مجال الدراسة مطلوب',
      yearsOfExperience: 'سنوات الخبرة مطلوبة',
      specialization: 'اختر تخصصًا واحدًا على الأقل',
      softwareProficiency: 'البرامج التي تتقنها مطلوبة',
      cvFile: 'السيرة الذاتية مطلوبة',
      teachingStyle: 'أسلوب التدريس مطلوب',
      studentGuidance: 'هذا الحقل مطلوب',
      preferredSchedule: 'الجدول المفضل مطلوب',
      earliestStartDate: 'أقرب تاريخ للبدء مطلوب',
      hearAboutUs: 'يرجى إخبارنا كيف عرفت عنا',
    },
  },
};

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const CV_ALLOWED_EXTENSIONS = ['.pdf', '.doc', '.docx'];
const MATERIALS_ALLOWED_EXTENSIONS = ['.pdf', '.doc', '.docx', '.jpg', '.jpeg', '.png'];

const slideVariants = {
  enter: (direction) => ({ x: direction > 0 ? 300 : -300, opacity: 0 }),
  center: { x: 0, opacity: 1 },
  exit: (direction) => ({ x: direction < 0 ? 300 : -300, opacity: 0 }),
};

function InstructorApplication() {
  const { brandName, isRTL } = useLocale();
  const lang = isRTL ? 'ar' : 'en';
  const c = COPY[lang];
  const [currentStep, setCurrentStep] = useState(1);
  const [direction, setDirection] = useState(1);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [showCreatorAgreement, setShowCreatorAgreement] = useState(false);
  const [errors, setErrors] = useState({});
  const cvInputRef = useRef(null);
  const materialsInputRef = useRef(null);

  const [formState, setFormState] = useState({
    email: '',
    fullName: '',
    nationality: '',
    country: '',
    city: '',
    phoneCode: '+1',
    phoneNumber: '',
    educationLevel: '',
    fieldOfStudy: '',
    yearsOfExperience: '',
    specialization: [],
    previousTeachingExperience: '',
    softwareProficiency: '',
    institutionsOrStudios: '',
    notableWorks: '',
    websiteOrPortfolio: '',
    cvFile: null,
    teachingStyle: '',
    studentGuidance: '',
    existingCourseMaterials: '',
    courseMaterialsFile: null,
    preferredSchedule: '',
    earliestStartDate: '',
    hearAboutUs: '',
    additionalComments: '',
  });

  const getFileExtension = (filename = '') => {
    const lastDotIndex = filename.lastIndexOf('.');
    return lastDotIndex >= 0 ? filename.slice(lastDotIndex).toLowerCase() : '';
  };

  const resetFileInput = (inputRef) => {
    if (inputRef?.current) {
      inputRef.current.value = '';
    }
  };

  const updateField = (field, value) => {
    setFormState((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const setFieldError = (field, message) => {
    setErrors((prev) => ({ ...prev, [field]: message }));
  };

  const clearSelectedFile = (field, inputRef) => {
    resetFileInput(inputRef);
    updateField(field, null);
  };

  const handleFileSelection = (field, file, allowedExtensions, inputRef) => {
    if (!file) {
      clearSelectedFile(field, inputRef);
      return;
    }

    const fileExtension = getFileExtension(file.name);
    if (!allowedExtensions.includes(fileExtension)) {
      resetFileInput(inputRef);
      setFormState((prev) => ({ ...prev, [field]: null }));
      setFieldError(field, c.fileTypeError(allowedExtensions.join(', ')));
      return;
    }

    if (file.size > MAX_UPLOAD_BYTES) {
      resetFileInput(inputRef);
      setFormState((prev) => ({ ...prev, [field]: null }));
      setFieldError(field, c.fileSizeError);
      return;
    }

    updateField(field, file);
  };

  const toggleSpecialization = (spec) => {
    setFormState((prev) => {
      const current = prev.specialization;
      const updated = current.includes(spec)
        ? current.filter((s) => s !== spec)
        : [...current, spec];
      return { ...prev, specialization: updated };
    });
    if (errors.specialization) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next.specialization;
        return next;
      });
    }
  };

  const validateStep = (step) => {
    const newErrors = {};

    if (step === 1) {
      if (!formState.email.trim()) newErrors.email = c.errors.emailRequired;
      else if (!/\S+@\S+\.\S+/.test(formState.email)) newErrors.email = c.errors.emailInvalid;
      if (!formState.fullName.trim()) newErrors.fullName = c.errors.fullName;
      if (!formState.nationality.trim()) newErrors.nationality = c.errors.nationality;
      if (!formState.country.trim()) newErrors.country = c.errors.country;
      if (!formState.city.trim()) newErrors.city = c.errors.city;
      if (!formState.phoneNumber.trim()) newErrors.phoneNumber = c.errors.phoneNumber;
    }

    if (step === 2) {
      if (!formState.educationLevel) newErrors.educationLevel = c.errors.educationLevel;
      if (!formState.fieldOfStudy.trim()) newErrors.fieldOfStudy = c.errors.fieldOfStudy;
      if (!formState.yearsOfExperience.trim()) newErrors.yearsOfExperience = c.errors.yearsOfExperience;
      if (formState.specialization.length === 0) newErrors.specialization = c.errors.specialization;
    }

    if (step === 3) {
      if (!formState.softwareProficiency.trim()) newErrors.softwareProficiency = c.errors.softwareProficiency;
      if (!formState.cvFile) newErrors.cvFile = c.errors.cvFile;
    }

    if (step === 4) {
      if (!formState.teachingStyle.trim()) newErrors.teachingStyle = c.errors.teachingStyle;
      if (!formState.studentGuidance.trim()) newErrors.studentGuidance = c.errors.studentGuidance;
    }

    if (step === 5) {
      if (!formState.preferredSchedule.trim()) newErrors.preferredSchedule = c.errors.preferredSchedule;
      if (!formState.earliestStartDate) newErrors.earliestStartDate = c.errors.earliestStartDate;
      if (!formState.hearAboutUs.trim()) newErrors.hearAboutUs = c.errors.hearAboutUs;
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const goNext = () => {
    if (validateStep(currentStep)) {
      setDirection(1);
      setCurrentStep((prev) => Math.min(prev + 1, 5));
    }
  };

  const goBack = () => {
    setDirection(-1);
    setCurrentStep((prev) => Math.max(prev - 1, 1));
  };

  const submitApplication = async () => {
    setIsSubmitting(true);
    try {
      const data = new FormData();
      data.append('email', formState.email);
      data.append('fullName', formState.fullName);
      data.append('nationality', formState.nationality);
      data.append('country', formState.country);
      data.append('city', formState.city);
      data.append('phoneCode', formState.phoneCode);
      data.append('phoneNumber', formState.phoneNumber);
      data.append('educationLevel', formState.educationLevel);
      data.append('fieldOfStudy', formState.fieldOfStudy);
      data.append('yearsOfExperience', formState.yearsOfExperience);
      data.append('specialization', JSON.stringify(formState.specialization));
      data.append('previousTeachingExperience', formState.previousTeachingExperience);
      data.append('softwareProficiency', formState.softwareProficiency);
      data.append('institutionsOrStudios', formState.institutionsOrStudios);
      data.append('notableWorks', formState.notableWorks);
      data.append('websiteOrPortfolio', formState.websiteOrPortfolio);
      data.append('teachingStyle', formState.teachingStyle);
      data.append('studentGuidance', formState.studentGuidance);
      data.append('existingCourseMaterials', formState.existingCourseMaterials);
      data.append('preferredSchedule', formState.preferredSchedule);
      data.append('earliestStartDate', formState.earliestStartDate);
      data.append('hearAboutUs', formState.hearAboutUs);
      data.append('additionalComments', formState.additionalComments);
      data.append('creatorAgreementAccepted', 'true');
      if (formState.cvFile) data.append('cvFile', formState.cvFile);
      if (formState.courseMaterialsFile) data.append('courseMaterialsFile', formState.courseMaterialsFile);

      await axios.post('/api/instructor-applications', data, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      void trackPublicAnalyticsEvent('creator_application', { locale: isRTL ? 'ar' : 'en', path: '/apply-creator' });
      setShowCreatorAgreement(false);
      setIsSubmitted(true);
    } catch (err) {
      setErrors({ submit: err.response?.data?.error || err.response?.data?.message || c.genericError });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmit = () => {
    if (!validateStep(5)) return;
    setShowCreatorAgreement(true);
  };

  const renderError = (field) =>
    errors[field] ? (
      <motion.p
        initial={{ opacity: 0, y: -5 }}
        animate={{ opacity: 1, y: 0 }}
        className="text-red-500 text-xs mt-1"
      >
        {errors[field]}
      </motion.p>
    ) : null;

  const renderStep1 = () => (
    <div className="space-y-5">
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">{c.email}</label>
        <input
          type="email"
          value={formState.email}
          onChange={(e) => updateField('email', e.target.value)}
          className="input-field"
          placeholder={c.emailPh}
        />
        {renderError('email')}
      </div>
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">{c.fullName}</label>
        <input
          type="text"
          value={formState.fullName}
          onChange={(e) => updateField('fullName', e.target.value)}
          className="input-field"
          placeholder={c.fullNamePh}
        />
        {renderError('fullName')}
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">{c.nationality}</label>
          <input
            type="text"
            value={formState.nationality}
            onChange={(e) => updateField('nationality', e.target.value)}
            className="input-field"
            placeholder={c.nationalityPh}
          />
          {renderError('nationality')}
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">{c.country}</label>
          <input
            type="text"
            value={formState.country}
            onChange={(e) => updateField('country', e.target.value)}
            className="input-field"
            placeholder={c.countryPh}
          />
          {renderError('country')}
        </div>
      </div>
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">{c.city}</label>
        <input
          type="text"
          value={formState.city}
          onChange={(e) => updateField('city', e.target.value)}
          className="input-field"
          placeholder={c.cityPh}
        />
        {renderError('city')}
      </div>
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">{c.phone}</label>
        <div className="flex flex-col gap-3 sm:flex-row">
          <select
            value={formState.phoneCode}
            onChange={(e) => updateField('phoneCode', e.target.value)}
            className="input-field w-full sm:w-44 sm:flex-shrink-0"
          >
            {COUNTRY_CODES.map((cc) => (
              <option key={cc.code} value={cc.code}>{`${cc[lang]} (${cc.code})`}</option>
            ))}
          </select>
          <input
            type="tel"
            value={formState.phoneNumber}
            onChange={(e) => updateField('phoneNumber', e.target.value)}
            className="input-field flex-1"
            dir="ltr"
            placeholder={c.phonePh}
          />
        </div>
        {renderError('phoneNumber')}
      </div>
    </div>
  );

  const renderStep2 = () => (
    <div className="space-y-5">
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">{c.educationLevel}</label>
        <select
          value={formState.educationLevel}
          onChange={(e) => updateField('educationLevel', e.target.value)}
          className="input-field"
        >
          <option value="">{c.selectLevel}</option>
          {EDUCATION_LEVELS.map((option) => (
            <option key={option.value} value={option.value}>{option[lang]}</option>
          ))}
        </select>
        {renderError('educationLevel')}
      </div>
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">{c.fieldOfStudy}</label>
        <input
          type="text"
          value={formState.fieldOfStudy}
          onChange={(e) => updateField('fieldOfStudy', e.target.value)}
          className="input-field"
          placeholder={c.fieldOfStudyPh}
        />
        {renderError('fieldOfStudy')}
      </div>
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">{c.yearsOfExperience}</label>
        <input
          type="text"
          value={formState.yearsOfExperience}
          onChange={(e) => updateField('yearsOfExperience', e.target.value)}
          className="input-field"
          placeholder={c.yearsOfExperiencePh}
        />
        {renderError('yearsOfExperience')}
      </div>
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">{c.specialization}</label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {SPECIALIZATIONS.map(({ value: spec, [lang]: specLabel }) => (
            <label
              key={spec}
              className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer transition-all duration-200 ${
                formState.specialization.includes(spec)
                  ? 'border-primary-400 bg-primary-50 text-primary-700'
                  : 'border-gray-200 bg-white hover:border-gray-300'
              }`}
            >
              <input
                type="checkbox"
                checked={formState.specialization.includes(spec)}
                onChange={() => toggleSpecialization(spec)}
                className="w-4 h-4 rounded border-gray-300 text-primary-500 focus:ring-primary-500"
              />
              <span className="text-sm font-medium">{specLabel}</span>
            </label>
          ))}
        </div>
        {renderError('specialization')}
      </div>
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">{c.previousTeaching}</label>
        <textarea
          value={formState.previousTeachingExperience}
          onChange={(e) => updateField('previousTeachingExperience', e.target.value)}
          className="input-field min-h-[100px] resize-y"
          placeholder={c.previousTeachingPh}
          rows={4}
        />
      </div>
    </div>
  );

  const renderStep3 = () => (
    <div className="space-y-5">
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">{c.software}</label>
        <input
          type="text"
          value={formState.softwareProficiency}
          onChange={(e) => updateField('softwareProficiency', e.target.value)}
          className="input-field"
          placeholder={c.softwarePh}
        />
        {renderError('softwareProficiency')}
      </div>
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">{c.institutions}</label>
        <textarea
          value={formState.institutionsOrStudios}
          onChange={(e) => updateField('institutionsOrStudios', e.target.value)}
          className="input-field min-h-[100px] resize-y"
          placeholder={c.institutionsPh}
          rows={3}
        />
      </div>
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">{c.notableWorks}</label>
        <textarea
          value={formState.notableWorks}
          onChange={(e) => updateField('notableWorks', e.target.value)}
          className="input-field min-h-[100px] resize-y"
          placeholder={c.notableWorksPh}
          rows={3}
        />
      </div>
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">{c.website}</label>
        <input
          type="url"
          value={formState.websiteOrPortfolio}
          onChange={(e) => updateField('websiteOrPortfolio', e.target.value)}
          className="input-field"
          placeholder="https://your-portfolio.com"
        />
      </div>
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">{c.cv}</label>
        <div
          onClick={() => cvInputRef.current?.click()}
          className={`border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition-all duration-200 ${
            formState.cvFile
              ? 'border-primary-300 bg-primary-50'
              : errors.cvFile
              ? 'border-red-300 bg-red-50'
              : 'border-gray-300 hover:border-primary-400 hover:bg-gray-50'
          }`}
        >
          <input
            ref={cvInputRef}
            type="file"
            accept=".pdf,.doc,.docx"
            className="hidden"
            onChange={(e) => handleFileSelection('cvFile', e.target.files[0] || null, CV_ALLOWED_EXTENSIONS, cvInputRef)}
          />
          {formState.cvFile ? (
            <div className="flex flex-col items-center justify-center gap-3 text-center sm:flex-row sm:text-left">
              <svg className="w-8 h-8 text-primary-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <div className="min-w-0 sm:text-left">
                <p className="text-sm font-medium text-gray-800 break-words sm:truncate">{formState.cvFile.name}</p>
                <p className="text-xs text-gray-500">{(formState.cvFile.size / 1024 / 1024).toFixed(2)} MB</p>
              </div>
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); clearSelectedFile('cvFile', cvInputRef); }}
                className="text-gray-400 hover:text-red-500 transition-colors sm:ml-2"
                aria-label={c.removeFile}
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
          ) : (
            <>
              <svg className="w-10 h-10 text-gray-400 mx-auto mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
              </svg>
              <p className="text-sm text-gray-600 font-medium">{c.cvCta}</p>
              <p className="text-xs text-gray-400 mt-1">{c.cvHint}</p>
            </>
          )}
        </div>
        {renderError('cvFile')}
      </div>
    </div>
  );

  const renderStep4 = () => (
    <div className="space-y-5">
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">{c.teachingStyle}</label>
        <textarea
          value={formState.teachingStyle}
          onChange={(e) => updateField('teachingStyle', e.target.value)}
          className="input-field min-h-[120px] resize-y"
          placeholder={c.teachingStylePh}
          rows={4}
        />
        {renderError('teachingStyle')}
      </div>
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">{c.guidance}</label>
        <textarea
          value={formState.studentGuidance}
          onChange={(e) => updateField('studentGuidance', e.target.value)}
          className="input-field min-h-[120px] resize-y"
          placeholder={c.guidancePh}
          rows={4}
        />
        {renderError('studentGuidance')}
      </div>
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">{c.materials}</label>
        <textarea
          value={formState.existingCourseMaterials}
          onChange={(e) => updateField('existingCourseMaterials', e.target.value)}
          className="input-field min-h-[100px] resize-y"
          placeholder={c.materialsPh}
          rows={3}
        />
        <div className="mt-3">
          <div
            onClick={() => materialsInputRef.current?.click()}
            className={`border-2 border-dashed rounded-xl p-4 text-center cursor-pointer transition-all duration-200 ${
              formState.courseMaterialsFile
                ? 'border-primary-300 bg-primary-50'
                : 'border-gray-300 hover:border-primary-400 hover:bg-gray-50'
            }`}
          >
            <input
              ref={materialsInputRef}
              type="file"
              accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
              className="hidden"
              onChange={(e) => handleFileSelection('courseMaterialsFile', e.target.files[0] || null, MATERIALS_ALLOWED_EXTENSIONS, materialsInputRef)}
            />
            {formState.courseMaterialsFile ? (
              <div className="flex flex-col items-center justify-center gap-3 text-center sm:flex-row sm:text-left">
                <svg className="w-6 h-6 text-primary-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                <span className="min-w-0 text-sm font-medium text-gray-800 break-words sm:truncate">{formState.courseMaterialsFile.name}</span>
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); clearSelectedFile('courseMaterialsFile', materialsInputRef); }}
                  className="text-gray-400 hover:text-red-500 transition-colors sm:ml-2"
                aria-label={c.removeFile}
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
            ) : (
              <div className="space-y-1">
                <p className="text-sm text-gray-500">
                  <span className="text-primary-500 font-medium">{c.attachFile}</span> {c.optional}
                </p>
                <p className="text-xs text-gray-400">{c.materialsHint}</p>
              </div>
            )}
          </div>
        </div>
        {renderError('courseMaterialsFile')}
      </div>
    </div>
  );

  const renderStep5 = () => (
    <div className="space-y-5">
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">{c.schedule}</label>
        <textarea
          value={formState.preferredSchedule}
          onChange={(e) => updateField('preferredSchedule', e.target.value)}
          className="input-field min-h-[100px] resize-y"
          placeholder={c.schedulePh}
          rows={3}
        />
        {renderError('preferredSchedule')}
      </div>
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">{c.startDate}</label>
        <input
          type="date"
          value={formState.earliestStartDate}
          onChange={(e) => updateField('earliestStartDate', e.target.value)}
          className="input-field"
        />
        {renderError('earliestStartDate')}
      </div>
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">{c.hearAboutUs}</label>
        <select
          value={formState.hearAboutUs}
          onChange={(e) => updateField('hearAboutUs', e.target.value)}
          className="input-field"
        >
          <option value="">{c.selectOption}</option>
          {HEAR_ABOUT_US_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>{option[lang]}</option>
          ))}
        </select>
        {renderError('hearAboutUs')}
      </div>
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">{c.comments}</label>
        <textarea
          value={formState.additionalComments}
          onChange={(e) => updateField('additionalComments', e.target.value)}
          className="input-field min-h-[100px] resize-y"
          placeholder={c.commentsPh}
          rows={4}
        />
      </div>
    </div>
  );

  const stepRenderers = { 1: renderStep1, 2: renderStep2, 3: renderStep3, 4: renderStep4, 5: renderStep5 };

  if (isSubmitted) {
    return (
      <div className="min-h-screen flex items-center justify-center py-12 px-4 relative overflow-hidden bg-gray-50">
        <div className="absolute inset-0 mesh-gradient" />
        <div className="absolute inset-0 overflow-hidden">
          <div className="floating-orb w-[400px] h-[400px] bg-emerald-100/50 top-[-100px] left-[-100px] animate-float" />
          <div className="floating-orb w-[300px] h-[300px] bg-primary-100/40 bottom-[-50px] right-[-50px] animate-float-slow" />
        </div>
        <motion.div
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
          className="relative w-full max-w-lg text-center"
        >
          <div className="card p-6 sm:p-10">
            <motion.div
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ delay: 0.2, type: 'spring', stiffness: 200, damping: 15 }}
              className="w-20 h-20 bg-emerald-100 rounded-full flex items-center justify-center mx-auto mb-6"
            >
              <svg className="w-10 h-10 text-emerald-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
              </svg>
            </motion.div>
            <h2 className="text-2xl font-bold text-gray-900 mb-3 sm:text-3xl">{c.successTitle}</h2>
            <p className="text-base text-gray-500 sm:text-lg mb-8">
              {c.successBody(brandName)}
            </p>
            <Link to="/" className="btn-primary inline-block py-3 px-8 text-base">
              {c.backHome}
            </Link>
          </div>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="min-h-screen py-8 px-4 sm:py-12 relative overflow-hidden bg-gray-50">
      <div className="absolute inset-0 mesh-gradient" />
      <div className="absolute inset-0 overflow-hidden">
        <div className="floating-orb w-[400px] h-[400px] bg-cyan-100/50 top-[-100px] left-[-100px] animate-float" />
        <div className="floating-orb w-[300px] h-[300px] bg-primary-100/40 bottom-[-50px] right-[-50px] animate-float-slow" />
        <div className="floating-orb w-[200px] h-[200px] bg-orange-100/30 top-1/2 right-1/4 animate-glow-pulse" />
      </div>

      <div className="relative max-w-2xl mx-auto">
        <div className="text-center mb-10">
          <Link to="/" className="inline-block mb-6">
            <img src="/logo.png" alt={brandName} className="h-32 sm:h-40 w-auto mx-auto" />
          </Link>
          <h1 className="text-2xl sm:text-3xl md:text-4xl font-bold text-gray-900 mb-3">{c.title}</h1>
          <p className="text-base text-gray-500 sm:text-lg">{c.subtitle}</p>
        </div>

        <div className="card mb-8 p-4 md:p-6">
          <div className="flex items-center justify-between mb-3">
            {STEP_IDS.map((stepId, index) => (
              <div key={stepId} className="flex items-center flex-1">
                <div className="flex flex-col items-center">
                  <div
                    className={`w-9 h-9 rounded-full flex items-center justify-center text-sm font-bold transition-all duration-300 ${
                      currentStep > stepId
                        ? 'bg-primary-500 text-white'
                        : currentStep === stepId
                        ? 'bg-primary-500 text-white shadow-lg shadow-primary-500/30'
                        : 'bg-gray-100 text-gray-400'
                    }`}
                  >
                    {currentStep > stepId ? (
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                      </svg>
                    ) : (
                      stepId
                    )}
                  </div>
                  <span
                    className={`text-xs mt-1.5 font-medium hidden sm:block ${
                      currentStep >= stepId ? 'text-primary-600' : 'text-gray-400'
                    }`}
                  >
                    {c.steps[stepId]}
                  </span>
                </div>
                {index < STEP_IDS.length - 1 && (
                  <div className="flex-1 mx-2 mt-[-18px] sm:mt-[-18px]">
                    <div className="h-1 rounded-full bg-gray-100 overflow-hidden">
                      <motion.div
                        className="h-full bg-gradient-to-r from-primary-500 to-primary-400 rounded-full"
                        initial={false}
                        animate={{ width: currentStep > stepId ? '100%' : '0%' }}
                        transition={{ duration: 0.4 }}
                      />
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="card min-h-[360px] p-4 sm:p-6 md:min-h-[400px] md:p-8">
          <div className="mb-6">
            <h2 className="text-xl font-bold text-gray-900">
              {c.steps[currentStep]}
            </h2>
            <p className="text-sm text-gray-400 mt-1">{c.stepOf(currentStep)}</p>
          </div>

          {errors.submit && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              className="bg-red-50 border border-red-200 text-red-600 px-4 py-3 rounded-xl text-sm mb-6"
            >
              {errors.submit}
            </motion.div>
          )}

          <AnimatePresence mode="wait" custom={direction}>
            <motion.div
              key={currentStep}
              custom={direction}
              variants={slideVariants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
            >
              {stepRenderers[currentStep]()}
            </motion.div>
          </AnimatePresence>

          <div className={`mt-8 flex flex-col-reverse gap-3 pt-6 border-t border-gray-100 sm:flex-row ${currentStep > 1 ? 'sm:items-center sm:justify-between' : 'sm:justify-end'}`}>
            {currentStep > 1 ? (
              <button
                type="button"
                onClick={goBack}
                className="btn-secondary w-full items-center gap-2 sm:w-auto"
              >
                <svg className="w-4 h-4 flip-in-rtl" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                </svg>
                {c.back}
              </button>
            ) : (
              <div />
            )}
            {currentStep < 5 ? (
              <button
                type="button"
                onClick={goNext}
                className="btn-primary w-full items-center gap-2 sm:w-auto"
              >
                {c.next}
                <svg className="w-4 h-4 flip-in-rtl" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                </svg>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSubmit}
                disabled={isSubmitting}
                className="btn-primary w-full items-center gap-2 py-3 px-8 sm:w-auto"
              >
                {isSubmitting ? (
                  <span className="flex items-center gap-2">
                    <svg className="animate-spin w-5 h-5" viewBox="0 0 24 24" fill="none">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                    </svg>
                    {c.submitting}
                  </span>
                ) : (
                  c.submit
                )}
              </button>
            )}
          </div>
        </div>

        <CreatorAgreementModal
          open={showCreatorAgreement}
          onConfirm={submitApplication}
          onCancel={() => setShowCreatorAgreement(false)}
          isSubmitting={isSubmitting}
        />

        <p className="text-center text-gray-400 text-sm mt-6">
          {c.haveAccount}{' '}
          <Link to="/login" className="text-primary-500 hover:text-primary-600 font-medium transition-colors">
            {c.signIn}
          </Link>
        </p>
      </div>
    </div>
  );
}

export default InstructorApplication;
