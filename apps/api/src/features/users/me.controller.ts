import type { ChangeUsernameRequest, DeactivateRequest, UpdateMeRequest } from '@odin/shared';
import type { Request, Response } from 'express';
import { matchedData } from 'express-validator';
import { authUser } from '../../core/middleware/requireAuth.js';
import { uploadedFiles } from '../../core/uploads/index.js';
import { invalidAvatar } from './avatar.js';
import { removeAvatar, setAvatar } from './avatar.service.js';
import {
  changeUsername as changeUsernameOf,
  deactivate as deactivateUser,
  getMe,
  updateMe,
} from './me.service.js';

export async function show(req: Request, res: Response): Promise<void> {
  res.json(await getMe(authUser(req).id));
}

export async function update(req: Request, res: Response): Promise<void> {
  res.json(await updateMe(authUser(req).id, matchedData<UpdateMeRequest>(req)));
}

export async function uploadAvatar(req: Request, res: Response): Promise<void> {
  const [file] = uploadedFiles(req);
  if (!file) throw invalidAvatar('Choose an image to upload');
  res.json(await setAvatar(authUser(req).id, file.buffer));
}

export async function deleteAvatar(req: Request, res: Response): Promise<void> {
  await removeAvatar(authUser(req).id);
  res.sendStatus(204);
}

export async function changeUsername(req: Request, res: Response): Promise<void> {
  res.json(await changeUsernameOf(authUser(req).id, matchedData<ChangeUsernameRequest>(req)));
}

/**
 * The refresh cookie can't be cleared from here (its path is /api/auth), but every refresh token
 * is revoked, so the client's next refresh gets a 401 and that clears it.
 */
export async function deactivate(req: Request, res: Response): Promise<void> {
  await deactivateUser(authUser(req).id, matchedData<DeactivateRequest>(req));
  res.sendStatus(204);
}
