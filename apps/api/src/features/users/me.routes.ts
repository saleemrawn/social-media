import { Router } from 'express';
import { requireAuth } from '../../core/middleware/requireAuth.js';
import { avatarUpload } from './avatar.upload.js';
import * as controller from './me.controller.js';

// The rest of /me (settings, email, password, deactivate) arrives in build step 8, and the
// PUT /avatar rate limiter (spec section 10) in step 9.
export const meRouter = Router();

meRouter.use(requireAuth);
meRouter.put('/avatar', avatarUpload, controller.uploadAvatar);
meRouter.delete('/avatar', controller.deleteAvatar);
