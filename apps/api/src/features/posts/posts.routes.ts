import { Router } from 'express';
import { paginationValidators } from '../../core/pagination.js';
import { requireAuth } from '../../core/middleware/requireAuth.js';
import { requireVerified } from '../../core/middleware/requireVerified.js';
import { validate } from '../../core/middleware/validate.js';
import * as controller from './posts.controller.js';
import { createPostValidators, postIdParam, updatePostValidators } from './posts.validators.js';

// Creating and editing need a verified email (spec 5.10), so those routes add requireVerified.
// Rate limiters are added in build step A16 (spec section 10).
export const postsRouter = Router();

postsRouter.use(requireAuth);
postsRouter.post('/', requireVerified, createPostValidators, validate, controller.create);
postsRouter.get('/:id', postIdParam(), validate, controller.show);
postsRouter.get('/:id/replies', postIdParam(), paginationValidators, validate, controller.replies);
postsRouter.patch('/:id', requireVerified, updatePostValidators, validate, controller.update);
postsRouter.delete('/:id', postIdParam(), validate, controller.remove);
