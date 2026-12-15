import { DeleteObjectCommand, NoSuchKey, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { describe, expect, test, vi } from 'vitest';
import { createS3Client, createS3Storage, type S3Sender } from './s3Storage.js';

const BUCKET = 'odin-media';
/** Supabase serves a public bucket from a path, not from the root of a host. */
const PUBLIC_URL = 'https://project-ref.supabase.co/storage/v1/object/public/odin-media';

/** Records each command sent; `answer` decides what the bucket replies. */
function fakeClient(answer: (command: unknown) => Promise<unknown> = () => Promise.resolve({})) {
  const sent: unknown[] = [];
  const client: S3Sender = {
    send: vi.fn((command: unknown) => {
      sent.push(command);
      return answer(command);
    }),
  };
  return { client, sent };
}

describe('createS3Storage', () => {
  test('puts an object with its type and a long-lived immutable cache header', async () => {
    const { client, sent } = fakeClient();
    const storage = createS3Storage({ client, bucket: BUCKET, publicUrl: PUBLIC_URL });
    const body = Buffer.from('image');

    await storage.putObject('posts/a.webp', body, 'image/webp');

    expect(sent).toHaveLength(1);
    expect(sent[0]).toBeInstanceOf(PutObjectCommand);
    expect((sent[0] as PutObjectCommand).input).toEqual({
      Bucket: BUCKET,
      Key: 'posts/a.webp',
      Body: body,
      ContentType: 'image/webp',
      CacheControl: 'public, max-age=31536000, immutable',
    });
  });

  test('deletes an object', async () => {
    const { client, sent } = fakeClient();
    const storage = createS3Storage({ client, bucket: BUCKET, publicUrl: PUBLIC_URL });

    await storage.deleteObject('avatars/a.webp');

    expect(sent[0]).toBeInstanceOf(DeleteObjectCommand);
    expect((sent[0] as DeleteObjectCommand).input).toEqual({
      Bucket: BUCKET,
      Key: 'avatars/a.webp',
    });
  });

  test('treats deleting a missing object as done', async () => {
    const missing = new NoSuchKey({ message: 'The specified key does not exist.', $metadata: {} });
    const { client } = fakeClient(() => Promise.reject(missing));
    const storage = createS3Storage({ client, bucket: BUCKET, publicUrl: PUBLIC_URL });

    await expect(storage.deleteObject('avatars/gone.webp')).resolves.toBeUndefined();
  });

  test.each(['putObject', 'deleteObject'] as const)(
    'passes any other bucket error on from %s',
    async (method) => {
      const failure = new Error('AccessDenied');
      const { client } = fakeClient(() => Promise.reject(failure));
      const storage = createS3Storage({ client, bucket: BUCKET, publicUrl: PUBLIC_URL });

      const call =
        method === 'putObject'
          ? storage.putObject('posts/a.webp', Buffer.from('x'), 'image/webp')
          : storage.deleteObject('posts/a.webp');

      await expect(call).rejects.toBe(failure);
    },
  );

  test('serves objects from the public URL', () => {
    const { client } = fakeClient();
    const storage = createS3Storage({ client, bucket: BUCKET, publicUrl: PUBLIC_URL });

    expect(storage.publicUrl('avatars/a.webp')).toBe(`${PUBLIC_URL}/avatars/a.webp`);
  });
});

describe('createS3Client', () => {
  test('points an S3 client at the configured endpoint, region and credentials', async () => {
    const client = createS3Client({
      driver: 's3',
      endpoint: 'https://project-ref.storage.supabase.co/storage/v1/s3',
      region: 'eu-west-2',
      bucket: BUCKET,
      accessKeyId: 'key-id',
      secretAccessKey: 'secret',
      forcePathStyle: true,
      publicUrl: PUBLIC_URL,
    });

    expect(client).toBeInstanceOf(S3Client);
    expect(client.config.forcePathStyle).toBe(true);
    expect(await client.config.region()).toBe('eu-west-2');
    expect(await client.config.credentials()).toMatchObject({
      accessKeyId: 'key-id',
      secretAccessKey: 'secret',
    });
    expect(await client.config.endpoint?.()).toMatchObject({
      hostname: 'project-ref.storage.supabase.co',
      path: '/storage/v1/s3',
    });
  });
});
