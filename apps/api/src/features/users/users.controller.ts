import type { Request, Response } from 'express';
import { matchedData } from 'express-validator';
import { authUser } from '../../core/middleware/requireAuth.js';
import { pageQuery, type PageParams } from '../../core/pagination.js';
import * as usersService from './users.service.js';

interface UsernameParams {
  username: string;
}

export async function search(req: Request, res: Response): Promise<void> {
  const { q } = matchedData<{ q: string }>(req);
  res.json(await usersService.searchUsers(authUser(req).id, q));
}

export async function show(req: Request, res: Response): Promise<void> {
  const { username } = matchedData<UsernameParams>(req);
  res.json(await usersService.getProfile(authUser(req).id, username));
}

export async function posts(req: Request, res: Response): Promise<void> {
  const { username, ...page } = matchedData<UsernameParams & PageParams>(req);
  res.json(await usersService.getUserPosts(authUser(req).id, username, pageQuery(page)));
}

export async function replies(req: Request, res: Response): Promise<void> {
  const { username, ...page } = matchedData<UsernameParams & PageParams>(req);
  res.json(await usersService.getUserReplies(authUser(req).id, username, pageQuery(page)));
}
