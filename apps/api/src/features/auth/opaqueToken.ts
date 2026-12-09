import { createHash, randomBytes } from 'node:crypto';

/** 256 random bits (spec sections 5.9, 5.10 and 6). */
const TOKEN_BYTES = 32;

/** A random bearer secret for refresh, reset and verification tokens. Never store it raw. */
export function generateOpaqueToken(): string {
  return randomBytes(TOKEN_BYTES).toString('base64url');
}

/** The SHA-256 hex digest stored in place of the token. */
export function hashOpaqueToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
