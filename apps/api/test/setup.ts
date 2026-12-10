import { afterAll, beforeEach } from 'vitest';
import { prisma } from '../src/core/db.js';
import { resetDatabase } from './db.js';
import { installMailCapture } from './mail.js';

beforeEach(async () => {
  installMailCapture();
  await resetDatabase();
});

afterAll(async () => {
  await prisma.$disconnect();
});
