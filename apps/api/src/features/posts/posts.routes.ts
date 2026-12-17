import { Router, type RequestHandler } from 'express';
import { paginationValidators } from '../../core/pagination.js';
import { postsLimiter } from '../../core/middleware/rateLimit.js';
import { requireAuth } from '../../core/middleware/requireAuth.js';
import { requireVerified } from '../../core/middleware/requireVerified.js';
import { validate } from '../../core/middleware/validate.js';
import * as controller from './posts.controller.js';
import { editImagesUpload, postImagesUpload } from './posts.upload.js';
import { createPostValidators, postIdParam, updatePostValidators } from './posts.validators.js';

// Creating and editing need a verified email (spec 5.10), so those routes add requireVerified.
// Creating (posts and replies) has a per-user rate limiter (spec section 10), which counts the
// request before multer reads any image. An edit that uploads images costs the same, so it shares
// that budget; a JSON edit has only the global limit.
const uploadLimiter: RequestHandler = (req, res, next) => {
  if (req.is('multipart/*')) void postsLimiter(req, res, next);
  else next();
};

export const postsRouter = Router();

postsRouter.use(requireAuth);
postsRouter.post(
  '/',
  requireVerified,
  postsLimiter,
  postImagesUpload,
  createPostValidators,
  validate,
  controller.create,
);
postsRouter.get('/:id', postIdParam(), validate, controller.show);
postsRouter.get('/:id/replies', postIdParam(), paginationValidators, validate, controller.replies);
postsRouter.patch(
  '/:id',
  requireVerified,
  uploadLimiter,
  editImagesUpload,
  updatePostValidators,
  validate,
  controller.update,
);
postsRouter.delete('/:id', postIdParam(), validate, controller.remove);
