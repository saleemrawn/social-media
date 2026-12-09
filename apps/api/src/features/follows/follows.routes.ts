import { Router } from 'express';
import { requireAuth } from '../../core/middleware/requireAuth.js';
import { validate } from '../../core/middleware/validate.js';
import { paginationValidators } from '../../core/pagination.js';
import { usernameParam } from '../../core/userLookup.js';
import * as controller from './follows.controller.js';
import { userIdParam } from './follows.validators.js';

// Mounted on /users next to `users`, so each route authenticates itself (see users.routes.ts).
// POST /follow gets requireVerified in build step A15 and the follows rate limiter in A16.
export const followsRouter = Router();

followsRouter.post('/:username/follow', requireAuth, usernameParam(), validate, controller.follow);
followsRouter.delete(
  '/:username/follow',
  requireAuth,
  usernameParam(),
  validate,
  controller.unfollow,
);
followsRouter.get(
  '/:username/followers',
  requireAuth,
  usernameParam(),
  paginationValidators,
  validate,
  controller.followers,
);
followsRouter.get(
  '/:username/following',
  requireAuth,
  usernameParam(),
  paginationValidators,
  validate,
  controller.following,
);

/** Mounted on /me/follow-requests, ahead of `meRouter`: the viewer's incoming requests. */
export const followRequestsRouter = Router();

followRequestsRouter.use(requireAuth);
followRequestsRouter.get('/', paginationValidators, validate, controller.requests);
followRequestsRouter.post('/:userId/accept', userIdParam(), validate, controller.acceptRequest);
followRequestsRouter.delete('/:userId', userIdParam(), validate, controller.rejectRequest);
