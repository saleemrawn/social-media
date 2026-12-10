import type { ChangeUsernameRequest, UpdateMeRequest } from '@odin/shared';
import type { Request, Response } from 'express';
import { matchedData } from 'express-validator';
import { authUser } from '../../core/middleware/requireAuth.js';
import { invalidAvatar } from './avatar.js';
import { removeAvatar, setAvatar } from './avatar.service.js';
import { changeUsername as changeUsernameOf, getMe, updateMe } from './me.service.js';

export async function show(req: Request, res: Response): Promise<void> {
  res.json(await getMe(authUser(req).id));
}

export async function update(req: Request, res: Response): Promise<void> {
  res.json(await updateMe(authUser(req).id, matchedData<UpdateMeRequest>(req)));
}

export async function uploadAvatar(req: Request, res: Response): Promise<void> {
  if (!req.file) throw invalidAvatar('Choose an image to upload');
  res.json(await setAvatar(authUser(req).id, req.file.buffer));
}

export async function deleteAvatar(req: Request, res: Response): Promise<void> {
  await removeAvatar(authUser(req).id);
  res.sendStatus(204);
}

export async function changeUsername(req: Request, res: Response): Promise<void> {
  res.json(await changeUsernameOf(authUser(req).id, matchedData<ChangeUsernameRequest>(req)));
}
