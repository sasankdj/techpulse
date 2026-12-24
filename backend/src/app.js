import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import { env } from './config/env.js';
import healthRoutes from './routes/health.js';
import newsRoutes from './routes/news.js';
import sourceRoutes from './routes/sources.js';
import taskRoutes from './routes/tasks.js';
import reminderRoutes from './routes/reminders.js';
import noteRoutes from './routes/notes.js';
import linkRoutes from './routes/links.js';
import automationRoutes from './routes/automations.js';
import notificationRoutes from './routes/notifications.js';
import telegramRoutes from './routes/telegram.js';
import settingsRoutes from './routes/settings.js';
import dashboardRoutes from './routes/dashboard.js';
import cronRoutes from './routes/cron.js';
import aiRoutes from './routes/ai.js';
import { notFoundHandler, errorHandler } from './middleware/errorHandler.js';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);

  const normalizeOrigin = (value) => String(value || '').trim().replace(/\/+$/, '').toLowerCase();

  const allowedOrigins = new Set(
    env.frontendUrl
      .split(',')
      .map(normalizeOrigin)
      .filter(Boolean)
  );

  const isOriginAllowed = (origin) => {
    if (!origin) return true;
    const normalized = normalizeOrigin(origin);
    if (allowedOrigins.has('*')) return true;
    if (allowedOrigins.has(normalized)) return true;
    if (/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(normalized)) return true;

    // Support wildcard patterns in FRONTEND_URL like https://*.vercel.app or https://techpulse-*.onrender.com
    for (const pattern of allowedOrigins) {
      if (pattern.includes('*')) {
        const regexStr = '^' + pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[a-z0-9-]+') + '$';
        if (new RegExp(regexStr, 'i').test(normalized)) return true;
      }
    }
    return false;
  };

  const corsOptions = {
    origin(origin, callback) {
      if (isOriginAllowed(origin)) {
        return callback(null, true);
      }
      const err = new Error(
        `Origin ${origin} not allowed by CORS. Add it to FRONTEND_URL on the backend service.`
      );
      err.statusCode = 403;
      err.code = 'CORS_NOT_ALLOWED';
      return callback(err);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Cron-Secret'],
    optionsSuccessStatus: 204,
  };

  app.use(cors(corsOptions));
  app.options('*', cors(corsOptions));

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );

  app.use(express.json({ limit: '1mb' }));

  if (env.nodeEnv !== 'test') {
    app.use(morgan('dev'));
  }

  const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 600,
    standardHeaders: true,
    legacyHeaders: false,
    skip: (req) => req.method === 'OPTIONS',
  });
  app.use('/api', apiLimiter);

  app.use('/api/health', healthRoutes);
  app.use('/api/news', newsRoutes);
  app.use('/api/sources', sourceRoutes);
  app.use('/api/tasks', taskRoutes);
  app.use('/api/reminders', reminderRoutes);
  app.use('/api/notes', noteRoutes);
  app.use('/api/links', linkRoutes);
  app.use('/api/automations', automationRoutes);
  app.use('/api/notifications', notificationRoutes);
  app.use('/api/telegram', telegramRoutes);
  app.use('/api/settings', settingsRoutes);
  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/cron', cronRoutes);
  app.use('/api/ai', aiRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
