import { Router } from 'express';
import { requireAuth } from '../../core/middleware/requireAuth.js';
import { validate } from '../../core/middleware/validate.js';
import { paginationValidators } from '../../core/pagination.js';
import { usernameParam } from '../../core/userLookup.js';
import * as controller from './blocks.controller.js';

// Mounted on /users next to `users` and `follows`, so each route authenticates itself (see
// users.routes.ts). Block and unblock stay open to unverified users (spec 5.10), so A15 adds no
// requireVerified here.
export const blocksRouter = Router();

blocksRouter.post('/:username/block', requireAuth, usernameParam(), validate, controller.block);
blocksRouter.delete('/:username/block', requireAuth, usernameParam(), validate, controller.unblock);

/** Mounted on /me/blocks, ahead of `meRouter`: the users the viewer blocks. */
export const myBlocksRouter = Router();

myBlocksRouter.use(requireAuth);
myBlocksRouter.get('/', paginationValidators, validate, controller.list);
