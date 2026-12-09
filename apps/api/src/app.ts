import express, { type Express } from 'express';
import { errorHandler, notFoundHandler } from './core/middleware/errorHandler.js';
import { passport } from './core/passport.js';
import { authRouter } from './features/auth/index.js';
import { feedRouter } from './features/feed/index.js';
import { postsRouter } from './features/posts/index.js';

const JSON_BODY_LIMIT = '16kb';

/** Builds the Express app. Each feature's router is mounted on `api` as it is built. */
export function createApp(): Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: JSON_BODY_LIMIT }));
  app.use(passport.initialize());

  const api = express.Router();
  api.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });
  api.use('/auth', authRouter);
  api.use('/feed', feedRouter);
  api.use('/posts', postsRouter);

  app.use('/api', api);
  app.use('/api', notFoundHandler);
  app.use(errorHandler);
  return app;
}
