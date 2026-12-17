import type { DescribeImageRequest } from '@odin/shared';
import type { Express } from 'express';
import { existsSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import sharp, { type FormatEnum } from 'sharp';
import request, { type Test } from 'supertest';
import { config } from '../src/core/config.js';
import { authHeader } from './auth.js';

const POSTS_DIR = join(config.uploadDir, 'posts');

export interface TestUpload {
  file: Buffer;
  name?: string;
}

interface MultipartImages {
  images?: readonly TestUpload[];
  alt?: readonly string[];
  /** Files in a field other than `images`. */
  field?: string;
}

export interface MultipartPost extends MultipartImages {
  content?: string;
  parentId?: string;
}

export interface MultipartEdit extends MultipartImages {
  content?: string;
  removeImages?: readonly string[];
  describeImages?: readonly DescribeImageRequest[];
}

/** A solid-colour test image; JPEGs carry EXIF so stripping can be checked. */
export function testImage(
  format: keyof FormatEnum = 'png',
  width = 300,
  height = 200,
): Promise<Buffer> {
  const pipeline = sharp({
    create: { width, height, channels: 3, background: { r: 204, g: 102, b: 51 } },
  });
  const withExif =
    format === 'jpeg' ? pipeline.withExif({ IFD0: { Copyright: 'secret' } }) : pipeline;
  return withExif.toFormat(format).toBuffer();
}

function attachImages(req: Test, { images = [], alt = [], field = 'images' }: MultipartImages) {
  const described = alt.reduce((sent, text, index) => sent.field(`alt[${index}]`, text), req);
  return images.reduce(
    (sent, { file, name }, index) => sent.attach(field, file, name ?? `image-${index}.png`),
    described,
  );
}

/** POST /api/posts as multipart, the way the web composer sends images. */
export function sendPost(app: Express, user: { id: string }, post: MultipartPost): Test {
  let req = request(app).post('/api/posts').set(authHeader(user));
  if (post.content !== undefined) req = req.field('content', post.content);
  if (post.parentId !== undefined) req = req.field('parentId', post.parentId);
  return attachImages(req, post);
}

/** PATCH /api/posts/:id as multipart, the way the web editor sends an edit that adds images. */
export function sendEdit(
  app: Express,
  user: { id: string },
  postId: string,
  edit: MultipartEdit,
): Test {
  let req = request(app).patch(`/api/posts/${postId}`).set(authHeader(user));
  if (edit.content !== undefined) req = req.field('content', edit.content);
  (edit.removeImages ?? []).forEach((id, index) => {
    req = req.field(`removeImages[${index}]`, id);
  });
  (edit.describeImages ?? []).forEach(({ id, alt }, index) => {
    req = req.field(`describeImages[${index}][id]`, id).field(`describeImages[${index}][alt]`, alt);
  });
  return attachImages(req, edit);
}

/** Where a local `/uploads/…` URL lives on disk. */
export function diskPathOf(url: string): string {
  return join(config.uploadDir, url.slice('/uploads/'.length));
}

/** The post image files stored for a user, whatever post they belong to. */
export async function storedFilesOf(userId: string): Promise<string[]> {
  if (!existsSync(POSTS_DIR)) return [];
  return (await readdir(POSTS_DIR)).filter((file) => file.startsWith(userId));
}
