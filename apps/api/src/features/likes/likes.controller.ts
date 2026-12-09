import type { Request, Response } from 'express';
import { matchedData } from 'express-validator';
import { authUser } from '../../core/middleware/requireAuth.js';
import { pageQuery, type PageParams } from '../../core/pagination.js';
import { listUserLikes } from './likes.lists.js';
import { likePost, unlikePost } from './likes.service.js';

interface PostIdParams {
  id: string;
}

interface UsernameParams {
  username: string;
}

export async function like(req: Request, res: Response): Promise<void> {
  const { id } = matchedData<PostIdParams>(req);
  res.json(await likePost(authUser(req).id, id));
}

export async function unlike(req: Request, res: Response): Promise<void> {
  const { id } = matchedData<PostIdParams>(req);
  res.json(await unlikePost(authUser(req).id, id));
}

export async function list(req: Request, res: Response): Promise<void> {
  const { username, ...page } = matchedData<UsernameParams & PageParams>(req);
  res.json(await listUserLikes(authUser(req).id, username, pageQuery(page)));
}
