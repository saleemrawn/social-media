import type { CreatePostRequest, UpdatePostRequest } from '@odin/shared';
import type { Request, Response } from 'express';
import { matchedData } from 'express-validator';
import { authUser } from '../../core/middleware/requireAuth.js';
import { pageQuery, type PageParams } from '../../core/pagination.js';
import * as postsService from './posts.service.js';
import { getThread, listReplies } from './posts.thread.js';

interface PostIdParams {
  id: string;
}

export async function create(req: Request, res: Response): Promise<void> {
  const post = await postsService.createPost(authUser(req).id, matchedData<CreatePostRequest>(req));
  res.status(201).json(post);
}

export async function show(req: Request, res: Response): Promise<void> {
  const { id } = matchedData<PostIdParams>(req);
  res.json(await getThread(authUser(req).id, id));
}

export async function replies(req: Request, res: Response): Promise<void> {
  const { id, ...page } = matchedData<PostIdParams & PageParams>(req);
  res.json(await listReplies(authUser(req).id, id, pageQuery(page)));
}

export async function update(req: Request, res: Response): Promise<void> {
  const { id, ...input } = matchedData<PostIdParams & UpdatePostRequest>(req);
  res.json(await postsService.updatePost(authUser(req).id, id, input));
}

export async function remove(req: Request, res: Response): Promise<void> {
  const { id } = matchedData<PostIdParams>(req);
  await postsService.deletePost(authUser(req).id, id);
  res.sendStatus(204);
}
