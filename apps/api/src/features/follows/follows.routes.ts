import { Router } from 'express';
import { likesFollowsLimiter } from '../../core/middleware/rateLimit.js';
import { requireAuth } from '../../core/middleware/requireAuth.js';
import { requireVerified } from '../../core/middleware/requireVerified.js';
import { validate } from '../../core/middleware/validate.js';
import { paginationValidators } from '../../core/pagination.js';
import { usernameParam } from '../../core/userLookup.js';
import * as controller from './follows.controller.js';
import { userIdParam } from './follows.validators.js';

// Mounted on /users next to `users`, so each route authenticates itself (see users.routes.ts).
// Following needs a verified email (spec 5.10); unfollowing doesn't. Both share the likes and
// follows rate limit (spec section 10).
export const followsRouter = Router();

followsRouter.post(
  '/:username/follow',
  requireAuth,
  requireVerified,
  likesFollowsLimiter,
  usernameParam(),
  validate,
  controller.follow,
);
followsRouter.delete(
  '/:username/follow',
  requireAuth,
  likesFollowsLimiter,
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
