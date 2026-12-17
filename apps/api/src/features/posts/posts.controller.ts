import type { CreatePostRequest, UpdatePostRequest } from '@odin/shared';
import type { Request, Response } from 'express';
import { matchedData } from 'express-validator';
import { authUser } from '../../core/middleware/requireAuth.js';
import { pageQuery, type PageParams } from '../../core/pagination.js';
import { uploadedFiles } from '../../core/uploads/index.js';
import { updatePost } from './posts.edit.js';
import type { ImageUpload } from './posts.images.js';
import * as postsService from './posts.service.js';
import { getThread, listReplies } from './posts.thread.js';

interface PostIdParams {
  id: string;
}

interface NewImageFields {
  /** One alt text per uploaded image, by position; never longer than the files (validators). */
  alt?: string[];
}

/** The images sent with a multipart request, each with its alt text; none for a JSON one. */
function imageUploads(req: Request, alt: readonly string[]): ImageUpload[] {
  return uploadedFiles(req).map((file, position) => ({
    upload: file.buffer,
    alt: alt[position] ?? '',
  }));
}

/** A JSON post, or a multipart one with images and their alt text (spec section 9). */
export async function create(req: Request, res: Response): Promise<void> {
  const { alt = [], ...input } = matchedData<CreatePostRequest & NewImageFields>(req);
  const post = await postsService.createPost(authUser(req).id, input, imageUploads(req, alt));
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

/** A JSON edit, or a multipart one with the images it adds (spec section 9). */
export async function update(req: Request, res: Response): Promise<void> {
  const {
    id,
    alt = [],
    ...input
  } = matchedData<PostIdParams & UpdatePostRequest & NewImageFields>(req);
  res.json(await updatePost(authUser(req).id, id, input, imageUploads(req, alt)));
}

export async function remove(req: Request, res: Response): Promise<void> {
  const { id } = matchedData<PostIdParams>(req);
  await postsService.deletePost(authUser(req).id, id);
  res.sendStatus(204);
}
