import type { Request, Response } from 'express';
import { matchedData } from 'express-validator';
import { authUser } from '../../core/middleware/requireAuth.js';
import { pageQuery, type PageParams } from '../../core/pagination.js';
import { getFeed } from './feed.service.js';

export async function show(req: Request, res: Response): Promise<void> {
  const page = pageQuery(matchedData<PageParams>(req));
  res.json(await getFeed(authUser(req).id, page));
}
