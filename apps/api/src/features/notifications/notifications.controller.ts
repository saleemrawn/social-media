import type { MarkNotificationsReadRequest, UnreadCountResponse } from '@odin/shared';
import type { Request, Response } from 'express';
import { matchedData } from 'express-validator';
import { authUser } from '../../core/middleware/requireAuth.js';
import { pageQuery, type PageParams } from '../../core/pagination.js';
import * as notificationsService from './notifications.service.js';

export async function list(req: Request, res: Response): Promise<void> {
  const page = pageQuery(matchedData<PageParams>(req));
  res.json(await notificationsService.listNotifications(authUser(req).id, page));
}

export async function unreadCount(req: Request, res: Response): Promise<void> {
  const count = await notificationsService.countUnread(authUser(req).id);
  res.json({ count } satisfies UnreadCountResponse);
}

export async function markRead(req: Request, res: Response): Promise<void> {
  const { ids } = matchedData<MarkNotificationsReadRequest>(req);
  await notificationsService.markRead(authUser(req).id, ids);
  res.sendStatus(204);
}
