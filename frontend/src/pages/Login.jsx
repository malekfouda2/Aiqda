import { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { motion } from 'framer-motion';
import useAuthStore from '../store/authStore';
import SocialAuthButtons from '../components/SocialAuthButtons';
import { useLocale } from '../i18n/useLocale';
import { getLocationPath } from '../utils/freePreview';
import { getDefaultRouteForRole } from '../utils/roles';

function Login() {
  const { t, isRTL, brandName } = useLocale();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const { login, isLoading, error } = useAuthStore();
  const navigate = useNavigate();
  const location = useLocation();
  const requestedPath = getLocationPath(location.state?.from);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const result = await login(email, password);
    if (result.success) {
      const userData = useAuthStore.getState().user;
      const defaultPath = getDefaultRouteForRole(userData?.role);
      const from = requestedPath || defaultPath;
      navigate(from, { replace: true });
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center py-12 px-4 relative overflow-hidden bg-gray-50">
      <div className="absolute inset-0 mesh-gradient" />
      
      <div className="absolute inset-0 overflow-hidden">
        <div className="floating-orb w-[400px] h-[400px] bg-primary-100/50 top-[-100px] right-[-100px] animate-float" />
        <div className="floating-orb w-[300px] h-[300px] bg-cyan-100/40 bottom-[-50px] left-[-50px] animate-float-slow" />
      </div>

      <motion.div
        initial={{ opacity: 0, y: 30 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
        className="relative w-full max-w-md"
      >
        <div className="text-center mb-10">
          <Link to="/" className="inline-block mb-8">
            <img src="/logo.png" alt={brandName} className="h-32 sm:h-40 w-auto mx-auto" />
          </Link>
          <h1 className="text-4xl font-bold text-gray-900 mb-3">{isRTL ? 'مرحبًا بعودتك' : 'Welcome Back'}</h1>
          <p className="text-gray-500 text-lg">{isRTL ? 'سجّل الدخول لمتابعة رحلة تطوير مهاراتك' : 'Sign in to continue your skills development journey'}</p>
        </div>

        <div className="card">
          <form onSubmit={handleSubmit} className="space-y-6">
            {error && (
              <motion.div
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                className="bg-red-50 border border-red-200 text-red-600 px-4 py-3 rounded-xl text-sm"
              >
                {error}
              </motion.div>
            )}

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                {t('common.emailAddress')}
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="input-field"
                placeholder={isRTL ? 'you@example.com' : 'you@example.com'}
                required
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                {t('common.password')}
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="input-field"
                placeholder={isRTL ? 'أدخل كلمة المرور' : 'Enter your password'}
                required
              />
              <div className={`mt-2 flex ${isRTL ? 'justify-start' : 'justify-end'}`}>
                <Link to="/forgot-password" className="text-sm text-primary-500 hover:text-primary-600 font-medium transition-colors">
                  {isRTL ? 'نسيت كلمة المرور؟' : 'Forgot password?'}
                </Link>
              </div>
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="btn-primary w-full py-4 text-base"
            >
              {isLoading ? (
                <span className="flex items-center justify-center gap-2">
                  <svg className="animate-spin w-5 h-5" viewBox="0 0 24 24" fill="none">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                  </svg>
                  {isRTL ? 'جارٍ تسجيل الدخول...' : 'Signing in...'}
                </span>
              ) : (isRTL ? 'تسجيل الدخول' : 'Sign In')}
            </button>
          </form>

          <div className="mt-7">
            <SocialAuthButtons redirectPath={requestedPath} />
          </div>

          <div className="divider my-8" />

          <div className="text-center">
            <p className="text-gray-500">
              {isRTL ? 'ليس لديك حساب؟ ' : "Don't have an account? "}
              <Link to="/register" state={location.state} className="text-primary-500 hover:text-primary-600 font-medium transition-colors">
                {isRTL ? 'أنشئ حسابًا' : 'Sign up'}
              </Link>
            </p>
          </div>
        </div>
      </motion.div>
    </div>
  );
}

export default Login;
