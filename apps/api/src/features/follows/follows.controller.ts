import type { Request, Response } from 'express';
import { matchedData } from 'express-validator';
import { authUser } from '../../core/middleware/requireAuth.js';
import { pageQuery, type PageParams } from '../../core/pagination.js';
import { listFollowers, listFollowing } from './follows.lists.js';
import {
  acceptFollowRequest,
  listFollowRequests,
  rejectFollowRequest,
} from './follows.requests.js';
import { followUser, unfollowUser } from './follows.service.js';

interface UsernameParams {
  username: string;
}

interface UserIdParams {
  userId: string;
}

export async function follow(req: Request, res: Response): Promise<void> {
  const { username } = matchedData<UsernameParams>(req);
  res.json(await followUser(authUser(req).id, username));
}

export async function unfollow(req: Request, res: Response): Promise<void> {
  const { username } = matchedData<UsernameParams>(req);
  await unfollowUser(authUser(req).id, username);
  res.sendStatus(204);
}

export async function followers(req: Request, res: Response): Promise<void> {
  const { username, ...page } = matchedData<UsernameParams & PageParams>(req);
  res.json(await listFollowers(authUser(req).id, username, pageQuery(page)));
}

export async function following(req: Request, res: Response): Promise<void> {
  const { username, ...page } = matchedData<UsernameParams & PageParams>(req);
  res.json(await listFollowing(authUser(req).id, username, pageQuery(page)));
}

export async function requests(req: Request, res: Response): Promise<void> {
  res.json(await listFollowRequests(authUser(req).id, pageQuery(matchedData<PageParams>(req))));
}

export async function acceptRequest(req: Request, res: Response): Promise<void> {
  const { userId } = matchedData<UserIdParams>(req);
  await acceptFollowRequest(authUser(req).id, userId);
  res.sendStatus(204);
}

export async function rejectRequest(req: Request, res: Response): Promise<void> {
  const { userId } = matchedData<UserIdParams>(req);
  await rejectFollowRequest(authUser(req).id, userId);
  res.sendStatus(204);
}
