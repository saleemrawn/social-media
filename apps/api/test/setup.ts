import { afterAll, beforeEach } from 'vitest';
import { prisma } from '../src/core/db.js';
import { resetRateLimits } from '../src/core/middleware/rateLimit.js';
import { resetDatabase } from './db.js';
import { installMailCapture } from './mail.js';

beforeEach(async () => {
  installMailCapture();
  await Promise.all([resetDatabase(), resetRateLimits()]);
});

afterAll(async () => {
  await prisma.$disconnect();
});
