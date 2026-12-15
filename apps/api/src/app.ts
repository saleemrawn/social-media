import express, { type Express, type RequestHandler } from 'express';
import helmet from 'helmet';
import { join } from 'node:path';
import { config } from './core/config.js';
import { errorHandler, notFoundHandler } from './core/middleware/errorHandler.js';
import { globalLimiter } from './core/middleware/rateLimit.js';
import { passport } from './core/passport.js';
import { LOCAL_UPLOADS_PATH, STORAGE_FOLDERS } from './core/storage/index.js';
import { authRouter, emailRouter, passwordRouter } from './features/auth/index.js';
import { blocksRouter, myBlocksRouter } from './features/blocks/index.js';
import { feedRouter } from './features/feed/index.js';
import { followRequestsRouter, followsRouter } from './features/follows/index.js';
import { postLikesRouter, userLikesRouter } from './features/likes/index.js';
import { notificationsRouter } from './features/notifications/index.js';
import { postsRouter } from './features/posts/index.js';
import { meRouter, usersRouter } from './features/users/index.js';

const JSON_BODY_LIMIT = '16kb';
/** Uploaded image keys are random and never reused, so browsers may cache them for good. */
const UPLOAD_CACHE_MAX_AGE = '1y';
/** API responses are per-user and some carry access tokens: no browser or proxy may keep them. */
const API_CACHE_CONTROL = 'no-store';

const noStore: RequestHandler = (_req, res, next) => {
  res.set('Cache-Control', API_CACHE_CONTROL);
  next();
};

/**
 * The local storage driver's files (spec section 9): each storage folder, and nothing else under
 * UPLOAD_DIR, public like the SPA's <img> tags expect.
 */
function serveLocalUploads(app: Express): void {
  for (const folder of STORAGE_FOLDERS) {
    app.use(
      `${LOCAL_UPLOADS_PATH}/${folder}`,
      express.static(join(config.uploadDir, folder), {
        index: false,
        dotfiles: 'ignore',
        immutable: true,
        maxAge: UPLOAD_CACHE_MAX_AGE,
      }),
    );
  }
}

/** Builds the Express app. Each feature's router is mounted on `api` as it is built. */
export function createApp(): Express {
  const app = express();
  // Security headers (spec section 12) on every response: API, uploads and errors alike.
  app.use(helmet());
  app.disable('x-powered-by');
  // Behind a reverse proxy, req.ip (and so every IP rate limit key) comes from X-Forwarded-For.
  if (config.trustProxy > 0) app.set('trust proxy', config.trustProxy);
  app.use(express.json({ limit: JSON_BODY_LIMIT }));
  app.use(passport.initialize());

  // Public, unlike everything under /api, which needs auth (spec section 6). With the s3 driver
  // the bucket serves the images itself.
  if (config.storage.driver === 'local') serveLocalUploads(app);

  const api = express.Router();
  api.use(noStore);
  api.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });
  // Every other /api request counts toward the global limit, on top of any limit of its own.
  api.use(globalLimiter);
  api.use('/auth', authRouter);
  api.use('/feed', feedRouter);
  api.use('/me/blocks', myBlocksRouter);
  api.use('/me/email', emailRouter);
  api.use('/me/follow-requests', followRequestsRouter);
  api.use('/me/password', passwordRouter);
  api.use('/me', meRouter);
  api.use('/notifications', notificationsRouter);
  api.use('/posts', postLikesRouter);
  api.use('/posts', postsRouter);
  api.use('/users', blocksRouter);
  api.use('/users', followsRouter);
  api.use('/users', userLikesRouter);
  api.use('/users', usersRouter);

  app.use('/api', api);
  app.use('/api', notFoundHandler);
  app.use(errorHandler);
  return app;
}
