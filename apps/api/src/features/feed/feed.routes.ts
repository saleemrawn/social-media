import { Router } from 'express';
import { requireAuth } from '../../core/middleware/requireAuth.js';
import { validate } from '../../core/middleware/validate.js';
import { paginationValidators } from '../../core/pagination.js';
import * as controller from './feed.controller.js';

export const feedRouter = Router();

feedRouter.get('/', requireAuth, paginationValidators, validate, controller.show);
