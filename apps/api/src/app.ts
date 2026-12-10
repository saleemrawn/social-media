import express, { type Express } from 'express';
import { join } from 'node:path';
import { config } from './core/config.js';
import { errorHandler, notFoundHandler } from './core/middleware/errorHandler.js';
import { globalLimiter } from './core/middleware/rateLimit.js';
import { passport } from './core/passport.js';
import { authRouter, emailRouter, passwordRouter } from './features/auth/index.js';
import { blocksRouter, myBlocksRouter } from './features/blocks/index.js';
import { feedRouter } from './features/feed/index.js';
import { followRequestsRouter, followsRouter } from './features/follows/index.js';
import { postLikesRouter, userLikesRouter } from './features/likes/index.js';
import { notificationsRouter } from './features/notifications/index.js';
import { postsRouter } from './features/posts/index.js';
import { meRouter, usersRouter } from './features/users/index.js';

const JSON_BODY_LIMIT = '16kb';
/** Avatar file names are random and never reused, so browsers may cache them for good. */
const AVATAR_CACHE_MAX_AGE = '1y';

/** Builds the Express app. Each feature's router is mounted on `api` as it is built. */
export function createApp(): Express {
  const app = express();
  app.disable('x-powered-by');
  // Behind a reverse proxy, req.ip (and so every IP rate limit key) comes from X-Forwarded-For.
  if (config.trustProxy > 0) app.set('trust proxy', config.trustProxy);
  app.use(express.json({ limit: JSON_BODY_LIMIT }));
  app.use(passport.initialize());

  // Public, like the SPA's <img> tags expect (spec section 6); everything under /api needs auth.
  app.use(
    '/uploads/avatars',
    express.static(join(config.uploadDir, 'avatars'), {
      index: false,
      dotfiles: 'ignore',
      immutable: true,
      maxAge: AVATAR_CACHE_MAX_AGE,
    }),
  );

  const api = express.Router();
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
