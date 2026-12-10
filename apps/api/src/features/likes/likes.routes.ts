import { Router } from 'express';
import { likesFollowsLimiter } from '../../core/middleware/rateLimit.js';
import { requireAuth } from '../../core/middleware/requireAuth.js';
import { requireVerified } from '../../core/middleware/requireVerified.js';
import { validate } from '../../core/middleware/validate.js';
import { paginationValidators } from '../../core/pagination.js';
import { usernameParam } from '../../core/userLookup.js';
import { postIdParam } from '../posts/index.js';
import * as controller from './likes.controller.js';

// Both routers share a prefix with another feature's router (/posts, /users), so each route
// authenticates itself instead of `use()` (see users.routes.ts).

// Liking needs a verified email (spec 5.10); unliking doesn't. Both share the likes and follows
// rate limit (spec section 10).
/** Mounted on /posts before `postsRouter`, whose `use(requireAuth)` would otherwise run first. */
export const postLikesRouter = Router();

postLikesRouter.post(
  '/:id/like',
  requireAuth,
  requireVerified,
  likesFollowsLimiter,
  postIdParam(),
  validate,
  controller.like,
);
postLikesRouter.delete(
  '/:id/like',
  requireAuth,
  likesFollowsLimiter,
  postIdParam(),
  validate,
  controller.unlike,
);

/** Mounted on /users: the profile Likes tab. */
export const userLikesRouter = Router();

userLikesRouter.get(
  '/:username/likes',
  requireAuth,
  usernameParam(),
  paginationValidators,
  validate,
  controller.list,
);
