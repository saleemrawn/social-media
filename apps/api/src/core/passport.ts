import type { RequestHandler } from 'express';
import passport from 'passport';
import { ExtractJwt, Strategy as JwtStrategy, type VerifiedCallback } from 'passport-jwt';
import { ACCESS_TOKEN_ALGORITHM, userIdFromPayload } from './accessToken.js';
import { config } from './config.js';
import { prisma } from './db.js';
import { AppError } from './errors.js';
import { CURRENT_USER_SELECT, type CurrentUserSource } from './userDto.js';

/** The signed-in user Passport puts on `req.user`: enough to build a `CurrentUser`. */
export type AuthUser = CurrentUserSource;

declare global {
  // Passport types `req.user` as `Express.User`; augmenting that global namespace is the only way in.
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    // eslint-disable-next-line @typescript-eslint/no-empty-object-type
    interface User extends AuthUser {}
  }
}

export const JWT_STRATEGY = 'jwt';

async function findActiveUser(userId: string | null): Promise<AuthUser | null> {
  if (!userId) return null;
  return prisma.user.findFirst({
    where: { id: userId, deactivatedAt: null },
    select: CURRENT_USER_SELECT,
  });
}

// Bearer access tokens (spec section 6). Deactivated or deleted users fail, which gives 401.
passport.use(
  JWT_STRATEGY,
  new JwtStrategy(
    {
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      secretOrKey: config.jwtAccessSecret,
      algorithms: [ACCESS_TOKEN_ALGORITHM],
    },
    (payload: unknown, done: VerifiedCallback) => {
      findActiveUser(userIdFromPayload(payload)).then(
        (user) => done(null, user ?? false),
        (error: unknown) => done(error),
      );
    },
  ),
);

/**
 * Runs a Passport strategy without sessions. A strategy failure becomes `401 UNAUTHORIZED` with
 * `failureMessage` in the usual error envelope (instead of Passport's plain-text 401 and
 * `WWW-Authenticate` challenge); strategy errors go to `errorHandler` unchanged.
 */
export function authenticate(strategy: string, failureMessage: string): RequestHandler {
  return (req, res, next) => {
    const run = passport.authenticate(
      strategy,
      { session: false },
      (error: unknown, user: Express.User | false | undefined) => {
        if (error) {
          next(error);
          return;
        }
        if (!user) {
          next(new AppError('UNAUTHORIZED', failureMessage));
          return;
        }
        req.user = user;
        next();
      },
    ) as RequestHandler;
    void run(req, res, next);
  };
}

export { passport };
