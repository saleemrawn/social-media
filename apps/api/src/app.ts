import express, { type Express } from 'express';
import { errorHandler, notFoundHandler } from './core/middleware/errorHandler.js';

const JSON_BODY_LIMIT = '16kb';

/** Builds the Express app. Each feature's router is mounted on `api` as it is built. */
export function createApp(): Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: JSON_BODY_LIMIT }));

  const api = express.Router();
  api.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.use('/api', api);
  app.use('/api', notFoundHandler);
  app.use(errorHandler);
  return app;
}
