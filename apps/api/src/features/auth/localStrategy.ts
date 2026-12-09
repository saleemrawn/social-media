import { Strategy as LocalStrategy } from 'passport-local';
import { passport } from '../../core/passport.js';
import { verifyCredentials } from './auth.service.js';

export const LOCAL_STRATEGY = 'local';

/** Username-or-email + password login. Bad credentials fail; a deactivated account errors (403). */
export function registerLocalStrategy(): void {
  passport.use(
    LOCAL_STRATEGY,
    new LocalStrategy(
      { usernameField: 'identifier', passwordField: 'password', session: false },
      (identifier, password, done) => {
        verifyCredentials(identifier, password).then(
          (user) => done(null, user ?? false),
          (error: unknown) => done(error),
        );
      },
    ),
  );
}
