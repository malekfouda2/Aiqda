import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

import authRoutes from './modules/auth/auth.routes.js';
import userRoutes from './modules/users/users.routes.js';
import subscriptionRoutes from './modules/subscriptions/subscriptions.routes.js';
import paymentRoutes from './modules/payments/payments.routes.js';
import courseRoutes from './modules/courses/courses.routes.js';
import lessonRoutes from './modules/lessons/lessons.routes.js';
import quizRoutes from './modules/quizzes/quizzes.routes.js';
import analyticsRoutes from './modules/analytics/analytics.routes.js';
import videoRoutes from './modules/video/video.routes.js';
import instructorAppRoutes from './modules/instructor-applications/instructorApplications.routes.js';
import studioAppRoutes from './modules/studio-applications/studioApplications.routes.js';
import consultationRoutes from './modules/consultations/consultations.routes.js';
import consultationBookingRoutes from './modules/consultations/consultationBookings.routes.js';
import contactMessageRoutes from './modules/contact-messages/contactMessages.routes.js';
import teamMemberRoutes from './modules/team-members/teamMembers.routes.js';
import partnerRoutes from './modules/partners/partners.routes.js';
import authenticationRoutes from './modules/authentication/authentication.routes.js';
import whatsappSettingsRoutes from './modules/whatsapp-settings/whatsappSettings.routes.js';
import notificationRoutes from './modules/notifications/notifications.routes.js';
import searchRoutes from './modules/search/search.routes.js';
import financeRoutes from './modules/finance/finance.routes.js';
import { getShareMetaForPath, injectShareMeta, isShareablePath } from './utils/shareMeta.js';

const app = express();

const contentSecurityPolicyDirectives = {
  defaultSrc: ["'self'"],
  baseUri: ["'self'"],
  fontSrc: ["'self'", 'https:', 'data:'],
  formAction: ["'self'"],
  frameAncestors: ["'self'"],
  frameSrc: [
    "'self'",
    'https://player.vimeo.com',
    'https://tap-sdks.b-cdn.net',
    'https://*.tap.company',
    'https://applepay.cdn-apple.com',
    'https://www.googletagmanager.com',
  ],
  imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
  objectSrc: ["'none'"],
  scriptSrc: [
    "'self'",
    'https://tap-sdks.b-cdn.net',
    'https://applepay.cdn-apple.com',
    'https://www.googletagmanager.com',
    'https://www.google-analytics.com',
    'https://connect.facebook.net',
  ],
  scriptSrcAttr: ["'none'"],
  styleSrc: ["'self'", 'https:', "'unsafe-inline'"],
  connectSrc: ["'self'", 'https:'],
  upgradeInsecureRequests: [],
};

const publicUploadsStaticOptions = {
  setHeaders: (res) => {
    // Public-facing images are requested from the frontend origin in local/dev setups.
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  }
};

app.disable('x-powered-by');

const trustProxySetting = (() => {
  if (process.env.TRUST_PROXY != null && process.env.TRUST_PROXY !== '') {
    const numericValue = Number(process.env.TRUST_PROXY);
    if (Number.isFinite(numericValue)) {
      return numericValue;
    }

    if (process.env.TRUST_PROXY === 'true') {
      return true;
    }

    if (process.env.TRUST_PROXY === 'false') {
      return false;
    }

    return process.env.TRUST_PROXY;
  }

  return process.env.NODE_ENV === 'production' ? 1 : false;
})();

app.set('trust proxy', trustProxySetting);
app.use(helmet({
  contentSecurityPolicy: {
    useDefaults: false,
    directives: contentSecurityPolicyDirectives,
  },
}));

const allowedOrigins = [
  process.env.FRONTEND_URL,
  'https://aiqda.pro',
  'https://www.aiqda.pro',
  'http://localhost:5000',
  'http://127.0.0.1:5000',
  'http://localhost:5001',
  'http://127.0.0.1:5001',
  'http://localhost:5002',
  'http://127.0.0.1:5002',
  'http://localhost:5005',
  'http://127.0.0.1:5005',
  'https://a2f9d045-a532-4991-b5f1-5e7645823ac8-00-rx0jwqf0xpdj.worf.replit.dev'
].filter(Boolean);

const localhostOriginPattern = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i;

app.use(cors({
  origin: function(origin, callback) {
    if (!origin) {
      callback(null, true);
      return;
    }

    const normalizedOrigin = origin.replace(/\/$/, '');
    const isAllowed =
      allowedOrigins.some((allowed) => normalizedOrigin === allowed.replace(/\/$/, '')) ||
      localhostOriginPattern.test(normalizedOrigin);

    if (isAllowed) {
      callback(null, true);
      return;
    }

    console.warn('[CORS] Rejected origin:', JSON.stringify(origin));
    callback(new Error('Not allowed by CORS'));
  },
  credentials: true
}));
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

app.use('/uploads/partners', express.static('uploads/partners', publicUploadsStaticOptions));
app.use('/uploads/authentication', express.static('uploads/authentication', publicUploadsStaticOptions));
app.use('/uploads/team-members', express.static('uploads/team-members', publicUploadsStaticOptions));
app.use('/uploads/course-thumbnails', express.static('uploads/course-thumbnails', publicUploadsStaticOptions));

app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/subscriptions', subscriptionRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/courses', courseRoutes);
app.use('/api/lessons', lessonRoutes);
app.use('/api/quizzes', quizRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/video', videoRoutes);
app.use('/api/instructor-applications', instructorAppRoutes);
app.use('/api/studio-applications', studioAppRoutes);
app.use('/api/consultations', consultationRoutes);
app.use('/api/consultation-bookings', consultationBookingRoutes);
app.use('/api/contact-messages', contactMessageRoutes);
app.use('/api/team-members', teamMemberRoutes);
app.use('/api/partners', partnerRoutes);
app.use('/api/authentication', authenticationRoutes);
app.use('/api/whatsapp-settings', whatsappSettingsRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/search', searchRoutes);
app.use('/api/finance', financeRoutes);

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', message: 'Aiqda API is running' });
});

const frontendDist = path.join(__dirname, '../../frontend/dist');
app.use(express.static(frontendDist));
const frontendIndexPath = path.join(frontendDist, 'index.html');
app.get('/{*path}', async (req, res, next) => {
  if (req.path.startsWith('/api/') || req.path.startsWith('/uploads/')) return next();

  // Shared creator/chapter links get Open Graph tags so social apps render a
  // rich preview (title, description, teaser poster) instead of a bare URL.
  if (isShareablePath(req.path)) {
    try {
      const meta = await getShareMetaForPath(req.path);
      if (meta) {
        const html = await fs.readFile(frontendIndexPath, 'utf8');
        const origin = `${req.protocol}://${req.get('host')}`;
        return res
          .type('html')
          .send(injectShareMeta(html, meta, { origin, url: `${origin}${req.path}` }));
      }
    } catch (error) {
      if (error.code !== 'ENOENT') console.error('Share meta render failed:', error.message);
    }
  }

  res.sendFile(frontendIndexPath);
});

app.use((err, req, res, next) => {
  console.error(err.stack);
  if (err.message === 'Not allowed by CORS') {
    return res.status(403).json({ error: err.message });
  }
  if (err.name === 'CastError' && err.kind === 'ObjectId') {
    return res.status(400).json({ error: 'Invalid resource id' });
  }
  if (err.name === 'ValidationError') {
    return res.status(400).json({ error: err.message });
  }
  if (err.name === 'MulterError' || err.message?.startsWith('Invalid file type')) {
    return res.status(400).json({ error: err.message });
  }
  res.status(500).json({ error: 'Something went wrong!' });
});

export default app;
