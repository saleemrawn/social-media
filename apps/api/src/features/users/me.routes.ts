import { Router } from 'express';
import { requireAuth } from '../../core/middleware/requireAuth.js';
import { validate } from '../../core/middleware/validate.js';
import { avatarUpload } from './avatar.upload.js';
import * as controller from './me.controller.js';
import {
  changeUsernameValidators,
  deactivateValidators,
  requireUpdateField,
  updateMeValidators,
} from './me.validators.js';

// The PUT /avatar rate limiter (spec section 10) arrives in build step A16. /me/follow-requests,
// /me/blocks, /me/email and /me/password are the follows, blocks and auth features' own routers,
// mounted ahead of this one in app.ts.
export const meRouter = Router();

meRouter.use(requireAuth);
meRouter.get('/', controller.show);
meRouter.patch('/', updateMeValidators, validate, requireUpdateField, controller.update);
meRouter.patch('/username', changeUsernameValidators, validate, controller.changeUsername);
meRouter.put('/avatar', avatarUpload, controller.uploadAvatar);
meRouter.delete('/avatar', controller.deleteAvatar);
meRouter.post('/deactivate', deactivateValidators, validate, controller.deactivate);
