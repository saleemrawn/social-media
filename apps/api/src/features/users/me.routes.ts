import { Router } from 'express';
import { avatarLimiter } from '../../core/middleware/rateLimit.js';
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

// PUT /avatar is rate limited (spec section 10) before multer reads the file. /me/follow-requests,
// /me/blocks, /me/email and /me/password are the follows, blocks and auth features' own routers,
// mounted ahead of this one in app.ts.
export const meRouter = Router();

meRouter.use(requireAuth);
meRouter.get('/', controller.show);
meRouter.patch('/', updateMeValidators, validate, requireUpdateField, controller.update);
meRouter.patch('/username', changeUsernameValidators, validate, controller.changeUsername);
meRouter.put('/avatar', avatarLimiter, avatarUpload, controller.uploadAvatar);
meRouter.delete('/avatar', controller.deleteAvatar);
meRouter.post('/deactivate', deactivateValidators, validate, controller.deactivate);
