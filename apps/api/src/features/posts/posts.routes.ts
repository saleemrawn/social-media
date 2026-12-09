import { Router } from 'express';
import { paginationValidators } from '../../core/pagination.js';
import { requireAuth } from '../../core/middleware/requireAuth.js';
import { validate } from '../../core/middleware/validate.js';
import * as controller from './posts.controller.js';
import { createPostValidators, postIdParam, updatePostValidators } from './posts.validators.js';

// requireVerified (build step 8) and rate limiters (step 9) are added later (spec 5.10, 10).
export const postsRouter = Router();

postsRouter.use(requireAuth);
postsRouter.post('/', createPostValidators, validate, controller.create);
postsRouter.get('/:id', postIdParam(), validate, controller.show);
postsRouter.get('/:id/replies', postIdParam(), paginationValidators, validate, controller.replies);
postsRouter.patch('/:id', updatePostValidators, validate, controller.update);
postsRouter.delete('/:id', postIdParam(), validate, controller.remove);
