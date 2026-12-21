import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import session from 'express-session';
import MongoStore from 'connect-mongo';
import rateLimit from 'express-rate-limit';

import { config } from './config/env.js';
import healthRoutes from './routes/health.routes.js';
import authRoutes from './modules/identity/auth.routes.js';
import adminRoutes from './modules/identity/admin.routes.js';
import portfolioRoutes from './modules/portfolio/portfolio.routes.js';
import messagingRoutes from './modules/messaging/messaging.routes.js';
import notificationRoutes from './modules/notifications/notification.routes.js';
import studioRoutes from './modules/studio/studio.routes.js';

const app = express();

app.disable('x-powered-by');

if (config.NODE_ENV === 'production') {
  app.set('trust proxy', 1);
}

app.use(helmet());

app.use(cors({
  origin(origin, callback) {
    if (!origin || config.CLIENT_ORIGINS.includes(origin)) {
      return callback(null, true);
    }

    return callback(new Error('Origin not allowed'));
  },
  credentials: true
}));

// Additional protection for browser-originated mutations.
app.use((req, res, next) => {
  const origin = req.get('origin');

  if (
    origin &&
    !['GET', 'HEAD', 'OPTIONS'].includes(req.method) &&
    !config.CLIENT_ORIGINS.includes(origin)
  ) {
    return res.status(403).json({
      success: false,
      error: 'Request origin not allowed'
    });
  }

  next();
});

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: false, limit: '1mb' }));

app.use('/api/', rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: 'draft-8',
  legacyHeaders: false
}));

app.use(session({
  name: 'artverse.sid',
  secret: config.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,

  store: MongoStore.create({
    mongoUrl: config.MONGODB_URI,
    collectionName: 'artverse_sessions',
    ttl: 12 * 60 * 60,
    touchAfter: 300
  }),

  cookie: {
    httpOnly: true,
    secure: config.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 12 * 60 * 60 * 1000,
    path: '/'
  }
}));

app.get('/', (_req, res) => {
  res.json({
    name: 'ARTVERSE GLOBAL',
    tagline: 'Where imagination becomes creation.',
    version: '1.0.0',
    api: '/api/v1'
  });
});

app.use('/api/v1/health', healthRoutes);
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/admin', adminRoutes);
app.use('/api/v1/portfolio', portfolioRoutes);
app.use('/api/v1/messaging', messagingRoutes);
app.use('/api/v1/notifications', notificationRoutes);
app.use('/api/v1/studio', studioRoutes);

app.use((_req, res) => {
  res.status(404).json({
    success: false,
    error: 'Resource not found'
  });
});

app.use((err, _req, res, _next) => {
  console.error('[ARTVERSE ERROR]', err.message);

  res.status(err.status || 500).json({
    success: false,
    error: config.NODE_ENV === 'production'
      ? 'An internal server error occurred'
      : err.message
  });
});

export default app;
