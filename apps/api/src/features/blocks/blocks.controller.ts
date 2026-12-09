import type { Request, Response } from 'express';
import { matchedData } from 'express-validator';
import { authUser } from '../../core/middleware/requireAuth.js';
import { pageQuery, type PageParams } from '../../core/pagination.js';
import { blockUser, listBlocks, unblockUser } from './blocks.service.js';

interface UsernameParams {
  username: string;
}

export async function block(req: Request, res: Response): Promise<void> {
  const { username } = matchedData<UsernameParams>(req);
  await blockUser(authUser(req).id, username);
  res.sendStatus(204);
}

export async function unblock(req: Request, res: Response): Promise<void> {
  const { username } = matchedData<UsernameParams>(req);
  await unblockUser(authUser(req).id, username);
  res.sendStatus(204);
}

export async function list(req: Request, res: Response): Promise<void> {
  res.json(await listBlocks(authUser(req).id, pageQuery(matchedData<PageParams>(req))));
}
