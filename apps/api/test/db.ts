import { config } from '../src/core/config.js';
import { prisma } from '../src/core/db.js';
import { truncateAllTables } from '../prisma/truncate.js';

/** Empties every table. Refuses to run unless connected to the test database. */
export async function resetDatabase(): Promise<void> {
  if (!config.isTest || config.databaseUrl !== process.env.DATABASE_URL_TEST) {
    throw new Error('resetDatabase() only runs against DATABASE_URL_TEST');
  }
  await truncateAllTables(prisma);
}
