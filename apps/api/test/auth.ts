import jwt from 'jsonwebtoken';
import { config } from '../src/core/config.js';

// TODO(Phase A step 2): delegate to the auth feature's token signer once it exists.
export function accessTokenFor(userId: string): string {
  return jwt.sign({ sub: userId }, config.jwtAccessSecret, {
    algorithm: 'HS256',
    expiresIn: config.accessTokenTtlSeconds,
  });
}

export function authHeader(user: { id: string }): { Authorization: string } {
  return { Authorization: `Bearer ${accessTokenFor(user.id)}` };
}
