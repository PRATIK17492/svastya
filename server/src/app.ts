import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env.js';
import { logger } from './utils/logger.js';
import { optionalAuth } from './middleware/auth.js';
import { generalLimiter } from './middleware/rateLimit.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';
import { nutritionRouter, ingredientsRouter } from './routes/nutrition.js';
import { dietRouter } from './routes/diet.js';
import { assistantRouter } from './routes/assistant.js';
import { wellnessRouter } from './routes/wellness.js';
import { pushRouter } from './routes/push.js';
import { systemRouter } from './routes/system.js';
import { accountRouter } from './routes/account.js';
import { ApiError } from './utils/errors.js';

export const app = express();

app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use(
  helmet({
    contentSecurityPolicy: env.isProduction
      ? {
          directives: {
            defaultSrc: ["'self'"],
            scriptSrc: ["'self'"],
            styleSrc: ["'self'", "'unsafe-inline'"],
            imgSrc: ["'self'", 'data:', 'https:'],
            connectSrc: ["'self'", 'https:'],
            fontSrc: ["'self'", 'data:'],
            workerSrc: ["'self'", 'blob:'],
            frameAncestors: ["'none'"],
            objectSrc: ["'none'"],
          },
        }
      : false,
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  }),
);

const allowedOrigins = new Set([
  env.clientOrigin,
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:4173',
  'http://localhost:5174',
]);

app.use(
  cors({
    origin(origin, callback) {
      if (!origin) return callback(null, true);
      if (!env.isProduction || allowedOrigins.has(origin)) return callback(null, true);
      return callback(new ApiError(403, 'ORIGIN_NOT_ALLOWED', 'This origin is not allowed. Set CLIENT_ORIGIN to your deployed website URL.'));
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'x-guest-id'],
    maxAge: 600,
  }),
);

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: false, limit: '1mb' }));

app.use('/api', optionalAuth);
app.use('/api', generalLimiter);

app.use('/api', (req, res, next) => {
  const started = Date.now();
  res.on('finish', () => {
    logger.info('api_request', {
      method: req.method,
      path: req.path,
      status: res.statusCode,
      ms: Date.now() - started,
      guest: req.authUser?.isGuest ?? null,
      uid: req.authUser?.uid ? `${req.authUser.uid.slice(0, 6)}…` : null,
    });
  });
  next();
});

app.use('/api/nutrition', nutritionRouter);
app.use('/api/ingredients', ingredientsRouter);
app.use('/api/diet', dietRouter);
app.use('/api/assistant', assistantRouter);
app.use('/api/wellness', wellnessRouter);
app.use('/api/push', pushRouter);
app.use('/api/account', accountRouter);
app.use('/api', systemRouter);

app.use('/api', notFound);

// Serve the built client from the same origin in production, if present.
const candidates = [
  path.resolve(process.cwd(), '../client/dist'),
  path.resolve(process.cwd(), 'client/dist'),
];
const clientDist = candidates.find((candidate) => fs.existsSync(path.join(candidate, 'index.html')));
if (clientDist) {
  app.use(express.static(clientDist, { index: false, maxAge: '1h' }));
  app.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/api')) return next();
    return res.sendFile(path.join(clientDist, 'index.html'));
  });
} else {
  app.get('/', (_req, res) => {
    res.json({
      name: 'Svasthya API',
      status: 'running',
      health: '/api/health',
      note: 'The React client runs separately with Vite during development. Run "npm run dev" from the project root.',
    });
  });
}

app.use(errorHandler);
