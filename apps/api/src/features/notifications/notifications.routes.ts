import { Router } from 'express';
import { requireAuth } from '../../core/middleware/requireAuth.js';
import { validate } from '../../core/middleware/validate.js';
import { paginationValidators } from '../../core/pagination.js';
import * as controller from './notifications.controller.js';
import { markReadValidators } from './notifications.validators.js';

export const notificationsRouter = Router();

notificationsRouter.use(requireAuth);
notificationsRouter.get('/', paginationValidators, validate, controller.list);
notificationsRouter.get('/unread-count', controller.unreadCount);
notificationsRouter.post('/read', markReadValidators, validate, controller.markRead);
