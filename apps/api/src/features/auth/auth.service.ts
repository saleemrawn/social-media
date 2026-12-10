import {
  normalizeEmail,
  normalizeUsername,
  type ChangePasswordRequest,
  type CurrentUser,
  type ReactivateRequest,
  type RegisterRequest,
  type ValidationErrorDetail,
} from '@odin/shared';
import { signAccessToken } from '../../core/accessToken.js';
import { isUniqueViolation, prisma } from '../../core/db.js';
import { AppError } from '../../core/errors.js';
import type { AuthUser } from '../../core/passport.js';
import { disconnectUser } from '../../core/realtime/index.js';
import { CURRENT_USER_SELECT, toCurrentUser, type CurrentUserSource } from '../../core/userDto.js';
import { assertCurrentPassword } from './currentPassword.js';
import { checkPassword, hashPassword } from './passwords.js';
import {
  invalidSession,
  issueRefreshToken,
  revokeAllRefreshTokens,
  revokeRefreshToken,
  rotateRefreshToken,
} from './refreshTokens.js';
import { sendVerificationEmail } from './emailVerification.js';
import { deleteResetTokens } from './resetTokens.js';
import { issueVerificationToken } from './verificationTokens.js';

/** Also used by reactivation (spec 5.8), so neither endpoint reveals which part was wrong. */
export const INVALID_CREDENTIALS_MESSAGE = 'Invalid username, email or password';

/** What a successful sign-in hands the controller: the body fields plus the cookie value. */
export interface AuthSession {
  readonly accessToken: string;
  readonly refreshToken: string;
  readonly user: CurrentUser;
}

function session(user: CurrentUserSource, refreshToken: string): AuthSession {
  return { accessToken: signAccessToken(user.id), refreshToken, user: toCurrentUser(user) };
}

function invalidCredentials(): AppError {
  return new AppError('UNAUTHORIZED', INVALID_CREDENTIALS_MESSAGE);
}

/** A sign-in candidate: the CurrentUser fields plus what the credential checks need. */
function findAccount(where: { email: string } | { username: string }) {
  return prisma.user.findUnique({
    where,
    select: { ...CURRENT_USER_SELECT, passwordHash: true, deactivatedAt: true },
  });
}

/** Throws 409 CONFLICT naming each field whose value another account already holds. */
async function assertAvailable(username: string, email: string): Promise<void> {
  const taken = await prisma.user.findMany({
    where: { OR: [{ username }, { email }] },
    select: { username: true, email: true },
  });
  const details: ValidationErrorDetail[] = [
    ...(taken.some((u) => u.username === username)
      ? [{ field: 'username', message: 'That username is taken' }]
      : []),
    ...(taken.some((u) => u.email === email)
      ? [{ field: 'email', message: 'An account with that email already exists' }]
      : []),
  ];
  if (details.length > 0) {
    throw new AppError('CONFLICT', 'That username or email is already in use', details);
  }
}

export async function register(input: RegisterRequest): Promise<AuthSession> {
  const username = normalizeUsername(input.username);
  const email = normalizeEmail(input.email);
  await assertAvailable(username, email);
  const passwordHash = await hashPassword(input.password);

  try {
    const { user, refresh, verificationToken } = await prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: { username, email, passwordHash, displayName: input.displayName },
      });
      return {
        user: created,
        refresh: await issueRefreshToken(tx, created.id),
        verificationToken: await issueVerificationToken(tx, created.id, email),
      };
    });
    // The account starts unverified (spec 5.10); the link is mailed once the token has committed.
    sendVerificationEmail({ to: email, username, token: verificationToken });
    return session(user, refresh.token);
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    // Lost a race with a concurrent registration: report which field it took.
    await assertAvailable(username, email);
    throw new AppError('CONFLICT', 'That username or email is already in use');
  }
}

/**
 * The passport-local verify step: the account behind a username or email and password, or null
 * when they don't match. A deactivated account throws 403, but only to someone who knows the
 * password (spec 5.8).
 */
export async function verifyCredentials(
  identifier: string,
  password: string,
): Promise<AuthUser | null> {
  const trimmed = identifier.trim();
  const where = trimmed.includes('@')
    ? { email: normalizeEmail(trimmed) }
    : { username: normalizeUsername(trimmed) };
  const user = await findAccount(where);

  const isPasswordValid = await checkPassword(password, user?.passwordHash);
  if (!user || !isPasswordValid) return null;
  if (user.deactivatedAt) {
    throw new AppError('ACCOUNT_DEACTIVATED', 'This account is deactivated');
  }
  const { passwordHash: _passwordHash, deactivatedAt: _deactivatedAt, ...authUser } = user;
  return authUser;
}

/** Signs in a user whose credentials were already verified: a new refresh token family. */
export async function startSession(user: AuthUser): Promise<AuthSession> {
  const refresh = await issueRefreshToken(prisma, user.id);
  return session(user, refresh.token);
}

export async function refresh(refreshToken: string | undefined): Promise<AuthSession> {
  if (!refreshToken) throw invalidSession();
  const rotated = await rotateRefreshToken(refreshToken);
  return session(rotated.user, rotated.token);
}

export async function logout(refreshToken: string | undefined): Promise<void> {
  if (refreshToken) await revokeRefreshToken(refreshToken);
}

/**
 * PATCH /me/password (spec 5.8). The refresh cookie never reaches /me, so the caller's own session
 * can't be told apart: every refresh token is revoked, open sockets are closed after commit, and
 * the caller gets a new session instead.
 */
export async function changePassword(
  user: AuthUser,
  input: ChangePasswordRequest,
): Promise<AuthSession> {
  await assertCurrentPassword(user.id, input.currentPassword);
  const passwordHash = await hashPassword(input.newPassword);

  const refreshToken = await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: user.id }, data: { passwordHash } });
    await revokeAllRefreshTokens(tx, user.id);
    await deleteResetTokens(tx, user.id);
    return issueRefreshToken(tx, user.id);
  });
  // Every session ends, open sockets included. The caller reconnects with the new access token.
  disconnectUser(user.id);
  return session(user, refreshToken.token);
}

/**
 * POST /auth/reactivate (spec 5.8): restores a deactivated account with a new password and signs
 * it in. An unknown email, a wrong password and an account that isn't deactivated all get the
 * same 401, and the password is checked in every case, so neither the answer nor its timing
 * reveals which accounts are deactivated.
 */
export async function reactivate(input: ReactivateRequest): Promise<AuthSession> {
  const user = await findAccount({ email: normalizeEmail(input.email) });
  const isPasswordValid = await checkPassword(input.currentPassword, user?.passwordHash);
  if (!user || !isPasswordValid || !user.deactivatedAt) throw invalidCredentials();
  const passwordHash = await hashPassword(input.newPassword);

  const refreshToken = await prisma.$transaction(async (tx) => {
    // Matching the checked hash and the deactivation makes a concurrent reactivation or password
    // reset win the race outright instead of both setting a password.
    const { count } = await tx.user.updateMany({
      where: { id: user.id, passwordHash: user.passwordHash, deactivatedAt: { not: null } },
      data: { passwordHash, deactivatedAt: null },
    });
    if (count === 0) throw invalidCredentials();
    await revokeAllRefreshTokens(tx, user.id);
    await deleteResetTokens(tx, user.id);
    return issueRefreshToken(tx, user.id);
  });
  return session(user, refreshToken.token);
}
