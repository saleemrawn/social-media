import { Router } from 'express';
import { requireAuth } from '../../core/middleware/requireAuth.js';
import { validate } from '../../core/middleware/validate.js';
import { avatarUpload } from './avatar.upload.js';
import * as controller from './me.controller.js';
import { requireUpdateField, updateMeValidators } from './me.validators.js';

// The rest of /me arrives in later build steps: username and password in A12, deactivate in A13
// and email in A15. The PUT /avatar rate limiter (spec section 10) comes in A16.
// /me/follow-requests and /me/blocks are the follows and blocks features' own routers, mounted
// ahead of this one in app.ts.
export const meRouter = Router();

meRouter.use(requireAuth);
meRouter.get('/', controller.show);
meRouter.patch('/', updateMeValidators, validate, requireUpdateField, controller.update);
meRouter.put('/avatar', avatarUpload, controller.uploadAvatar);
meRouter.delete('/avatar', controller.deleteAvatar);
