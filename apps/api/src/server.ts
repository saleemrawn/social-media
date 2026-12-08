import { createServer } from 'node:http';
import { createApp } from './app.js';
import { config } from './core/config.js';
import { prisma } from './core/db.js';

const SHUTDOWN_TIMEOUT_MS = 10_000;

const server = createServer(createApp());

server.on('error', (error) => {
  console.error('HTTP server error', error);
  process.exit(1);
});

server.listen(config.port, () => {
  console.log(`API listening on http://localhost:${config.port} (${config.nodeEnv})`);
});

function shutdown(signal: NodeJS.Signals): void {
  console.log(`${signal} received, shutting down`);
  const forceExit = setTimeout(() => process.exit(1), SHUTDOWN_TIMEOUT_MS);
  forceExit.unref();

  server.close((closeError) => {
    prisma
      .$disconnect()
      .catch((error: unknown) => console.error('Failed to disconnect Prisma', error))
      .finally(() => process.exit(closeError ? 1 : 0));
  });
}

process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
