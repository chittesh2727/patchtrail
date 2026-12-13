import cors from 'cors';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { getDatabaseMode, isDatabaseConnected } from './config/database';
import { env } from './config/env';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import aiRoutes from './routes/ai';
import analysisRoutes from './routes/analysis';
import authRoutes from './routes/auth';
import reportRoutes from './routes/reports';
import repositoryRoutes from './routes/repositories';

function getAllowedOrigins(): Set<string> {
  const configured = env.clientUrl
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const devDefaults =
    env.nodeEnv !== 'production'
      ? [
          'http://localhost:5173',
          'http://127.0.0.1:5173',
          'http://localhost:5174',
          'http://127.0.0.1:5174',
          'http://localhost:4173',
          'http://127.0.0.1:4173',
        ]
      : [];
  return new Set([...configured, ...devDefaults]);
}

export function createApp() {
  const app = express();
  const allowedOrigins = getAllowedOrigins();

  app.use(helmet());
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.has(origin)) {
          callback(null, true);
          return;
        }
        callback(new Error(`Origin ${origin} not allowed by CORS`));
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    })
  );
  app.use(express.json({ limit: '1mb' }));

  const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests, please try again later.', code: 'RATE_LIMITED' },
  });

  app.use('/api', apiLimiter);

  app.get('/api/health', (_req, res) => {
    const dbConnected = isDatabaseConnected();
    res.status(dbConnected ? 200 : 503).json({
      status: dbConnected ? 'ok' : 'degraded',
      service: 'patchtrail-api',
      databaseMode: getDatabaseMode(),
      databaseConnected: dbConnected,
      githubTokenConfigured: Boolean(env.githubToken),
      aiProvider: env.aiProvider,
      aiKeyConfigured: env.aiProvider !== 'rule-based',
      limits: {
        maxFilesPerRepo: env.maxFilesPerRepo,
        maxFileSizeBytes: env.maxFileSizeBytes,
      },
    });
  });

  app.use('/api', (_req, res, next) => {
    if (!isDatabaseConnected()) {
      res.status(503).json({
        error: 'Database connection is unavailable. Verify MongoDB is running or check MONGODB_URI.',
        code: 'DB_UNAVAILABLE',
      });
      return;
    }
    next();
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/repositories', repositoryRoutes);
  app.use('/api/analysis', analysisRoutes);
  app.use('/api/reports', reportRoutes);
  app.use('/api/ai', aiRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
