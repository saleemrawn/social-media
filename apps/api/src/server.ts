import { createServer } from 'node:http';
import { createApp } from './app.js';
import { config } from './core/config.js';
import { prisma } from './core/db.js';
import { attachRealtime, closeRealtime } from './core/realtime/index.js';

const SHUTDOWN_TIMEOUT_MS = 10_000;

const server = createServer(createApp());
attachRealtime(server);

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

  // Closing socket.io disconnects every socket, then closes the HTTP server it shares.
  closeRealtime()
    .then(() => prisma.$disconnect())
    .then(
      () => process.exit(0),
      (error: unknown) => {
        console.error('Shutdown failed', error);
        process.exit(1);
      },
    );
}

process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
