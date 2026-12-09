import { PrismaPg } from '@prisma/adapter-pg';
import { Prisma, PrismaClient } from '../generated/prisma/client.js';
import { config } from './config.js';

const UNIQUE_VIOLATION_CODE = 'P2002';
const RECORD_NOT_FOUND_CODE = 'P2025';

export const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: config.databaseUrl }),
});

/** A query or transaction client: lets helpers run inside or outside `prisma.$transaction`. */
export type Db = PrismaClient | Prisma.TransactionClient;

/** True when Prisma rejected a write because a unique constraint already holds the value. */
export function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError && error.code === UNIQUE_VIOLATION_CODE
  );
}

/** True when an update or delete matched no row (e.g. its `where` guard no longer holds). */
export function isRecordNotFound(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError && error.code === RECORD_NOT_FOUND_CODE
  );
}
