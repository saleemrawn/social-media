import { signAccessToken } from '../src/core/accessToken.js';

export function accessTokenFor(userId: string): string {
  return signAccessToken(userId);
}

export function authHeader(user: { id: string }): { Authorization: string } {
  return { Authorization: `Bearer ${accessTokenFor(user.id)}` };
}
