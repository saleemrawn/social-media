import { Router } from 'express';
import { requireAuth } from '../../core/middleware/requireAuth.js';
import { validate } from '../../core/middleware/validate.js';
import { paginationValidators } from '../../core/pagination.js';
import { usernameParam } from '../../core/userLookup.js';
import * as controller from './users.controller.js';
import { searchValidators } from './users.validators.js';

// `follows` shares the /users prefix, so each route authenticates itself instead of `use()`:
// a request that falls through to the other router doesn't run the JWT strategy twice.
export const usersRouter = Router();

// Before `/:username`; "search" is a reserved username, so it can't shadow a profile.
usersRouter.get('/search', requireAuth, searchValidators, validate, controller.search);
usersRouter.get('/:username', requireAuth, usernameParam(), validate, controller.show);
usersRouter.get(
  '/:username/posts',
  requireAuth,
  usernameParam(),
  paginationValidators,
  validate,
  controller.posts,
);
usersRouter.get(
  '/:username/replies',
  requireAuth,
  usernameParam(),
  paginationValidators,
  validate,
  controller.replies,
);
