import { Router } from 'express';
import { requireAuth } from '../../core/middleware/requireAuth.js';
import { avatarUpload } from './avatar.upload.js';
import * as controller from './me.controller.js';

// The rest of /me arrives in later build steps: profile settings in A7, follow requests in A8,
// blocks in A9, username and password in A12, deactivate in A13 and email in A15. The PUT /avatar
// rate limiter (spec section 10) comes in A16.
export const meRouter = Router();

meRouter.use(requireAuth);
meRouter.put('/avatar', avatarUpload, controller.uploadAvatar);
meRouter.delete('/avatar', controller.deleteAvatar);
