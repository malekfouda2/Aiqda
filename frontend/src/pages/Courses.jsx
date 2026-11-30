import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { coursesAPI, subscriptionsAPI } from '../services/api';
import LoadingSpinner from '../components/LoadingSpinner';
import { buildUploadUrl } from '../utils/uploads';
import { getLocalizedField } from '../i18n/translations';
import { useLocale } from '../i18n/useLocale';

function Courses() {
  const { locale, isRTL } = useLocale();
  const [courses, setCourses] = useState([]);
  const [packages, setPackages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all');

  useEffect(() => {
    fetchCourses();
  }, []);

  const fetchCourses = async () => {
    try {
      const [coursesResponse, packagesResponse] = await Promise.all([
        coursesAPI.getPublished(),
        subscriptionsAPI.getPackages(),
      ]);

      setCourses(coursesResponse.data || []);
      setPackages(packagesResponse.data || []);
    } catch (error) {
      console.error('Failed to fetch courses:', error);
    } finally {
      setLoading(false);
    }
  };

  const publishedCourseIds = new Set(courses.map((course) => course._id));
  const packageFilters = packages
    .map((pkg) => {
      // Only chapters filed directly under this tier. Higher tiers also unlock the
      // tiers they include, but those chapters belong under their own filter.
      const includedCourseIds = (pkg.courses || [])
        .map((course) => course?._id || course)
        .filter((courseId) => publishedCourseIds.has(courseId));

      if (includedCourseIds.length === 0) {
        return null;
      }

      return {
        id: pkg._id,
        label: getLocalizedField(pkg, 'name', locale),
        courseIds: new Set(includedCourseIds),
      };
    })
    .filter(Boolean);

  const activePackageFilter = packageFilters.find((pkg) => pkg.id === filter);
  const filteredCourses = courses.filter((course) => {
    if (filter === 'all') return true;
    return activePackageFilter?.courseIds.has(course._id);
  });

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <LoadingSpinner size="lg" text={isRTL ? 'جارٍ تحميل الفصول...' : 'Loading chapters...'} />
      </div>
    );
  }

  return (
    <div className="min-h-screen py-12 relative overflow-hidden">
      <div className="absolute inset-0 mesh-gradient opacity-30" />
      
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="floating-orb w-[400px] h-[400px] bg-primary-100/40 top-[-100px] left-[-100px] animate-float" />
        <div className="floating-orb w-[300px] h-[300px] bg-cyan-100/40 bottom-[-100px] right-[-50px] animate-float-slow" />
      </div>

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
          className="text-center mb-16"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: 0.1 }}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full glass mb-6"
          >
            <span className="text-lg">✨</span>
            <span className="text-sm text-gray-600">{isRTL ? 'فصول مميزة' : 'Premium Chapters'}</span>
          </motion.div>

          <h1 className="text-5xl font-bold text-gray-900 mb-6">
            {isRTL ? 'استكشف ما يلهم ' : 'Explore Our'}
            <span className="gradient-text"> {isRTL ? 'إبداعك' : 'Chapters'}</span>
          </h1>
          <p className="text-gray-500 max-w-2xl mx-auto text-lg">
            {isRTL
              ? ' فصول منتقاة بعناية من قلب الصناعة لتجارب ورؤى تستحق الاستكشاف.'
              : 'Discover chapters designed to help you master new skills and advance your career.'}
          </p>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
          className="flex flex-wrap justify-center gap-3 mb-12"
        >
          {[{ id: 'all', label: isRTL ? 'كل الفصول' : 'All Chapters' }, ...packageFilters].map((option) => (
            <button
              key={option.id}
              onClick={() => setFilter(option.id)}
              className={`px-5 py-2.5 rounded-xl text-sm font-medium transition-all duration-300 ${
                filter === option.id
                  ? 'bg-primary-500 text-white shadow-lg shadow-primary-500/25'
                  : 'bg-gray-50 text-gray-500 hover:bg-gray-100 hover:text-gray-900 border border-gray-200'
              }`}
            >
              {option.label}
            </button>
          ))}
        </motion.div>

        {filteredCourses.length === 0 ? (
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="text-center py-20"
          >
            <div className="w-24 h-24 mx-auto mb-6 rounded-3xl bg-gradient-to-br from-primary-50 to-cyan-50 flex items-center justify-center border border-primary-100">
              <span className="text-5xl">📚</span>
            </div>
            <h3 className="text-2xl font-semibold text-gray-900 mb-3">
              {filter === 'all'
                ? (isRTL ? 'لا توجد فصول متاحة' : 'No chapters available')
                : (isRTL ? 'لا توجد فصول ضمن هذه الخطة بعد' : 'No chapters in this plan yet')}
            </h3>
            <p className="text-gray-500 text-lg">
              {filter === 'all'
                ? (isRTL ? 'عد قريبًا لاكتشاف فصول جديدة!' : 'Check back soon for new chapters!')
                : (isRTL ? 'جرّب خطة اشتراك أخرى أو عد لاحقًا.' : 'Try another subscription plan or check back soon.')}
            </p>
          </motion.div>
        ) : (
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-8">
            {filteredCourses.map((course, index) => (
              <motion.div
                key={course._id}
                initial={{ opacity: 0, y: 30 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.1 + index * 0.1, duration: 0.5 }}
              >
                <Link to={`/chapters/${course._id}`} className="block card-hover h-full group">
                  <div className="aspect-video rounded-xl mb-5 overflow-hidden relative">
                    {course.thumbnail ? (
                      <img
                        src={buildUploadUrl(course.thumbnail)}
                        alt={getLocalizedField(course, 'title', locale)}
                        loading="lazy"
                        className="absolute inset-0 h-full w-full object-cover group-hover:scale-105 transition-transform duration-500"
                      />
                    ) : (
                      <div className="absolute inset-0 bg-gradient-to-br from-primary-900/60 via-brand-teal-dark/40 to-brand-blue-dark/60 flex items-center justify-center group-hover:scale-105 transition-transform duration-500">
                        <div className="w-16 h-16 rounded-2xl bg-white/10 backdrop-blur-sm flex items-center justify-center border border-white/10 group-hover:scale-110 transition-transform duration-300">
                          <span className="text-3xl">🎓</span>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 mb-3">
                    <span className="px-2.5 py-1 rounded-lg bg-gray-50 text-gray-500 text-xs font-medium">
                      {getLocalizedField(course, 'category', locale)}
                    </span>
                  </div>

                  <h3 className="text-xl font-semibold text-gray-900 mb-2 group-hover:text-primary-500 transition-colors line-clamp-2">
                    {getLocalizedField(course, 'title', locale)}
                  </h3>
                  <p className="text-gray-500 text-sm line-clamp-2 mb-5 leading-relaxed">
                    {getLocalizedField(course, 'description', locale)}
                  </p>

                  {(course.software || []).length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mb-4">
                      {course.software.map((tag) => (
                        <span key={tag} className="inline-flex items-center rounded-full border border-gray-200 bg-gray-50 px-2.5 py-0.5 text-xs font-medium text-gray-600">
                          🛠 {tag}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="divider mb-4" />

                  <div className="flex items-center justify-between text-sm">
                    <div className="flex items-center gap-2">
                      <div className="w-7 h-7 rounded-full bg-gradient-to-br from-primary-50 to-cyan-50 flex items-center justify-center">
                        <span className="text-xs">👤</span>
                      </div>
                      <span className="text-gray-500">
                        {getLocalizedField(course.instructor, 'name', locale) || (isRTL ? 'صانع المحتوى' : 'Creator')}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 text-primary-500 font-medium">
                      <span>📹</span>
                      <span>{course.lessonsCount || 0} {isRTL ? 'محتوى' : 'contents'}</span>
                    </div>
                  </div>
                </Link>
              </motion.div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default Courses;
