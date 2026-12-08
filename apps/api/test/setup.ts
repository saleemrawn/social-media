import { afterAll, beforeEach } from 'vitest';
import { prisma } from '../src/core/db.js';
import { resetDatabase } from './db.js';

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await prisma.$disconnect();
});
