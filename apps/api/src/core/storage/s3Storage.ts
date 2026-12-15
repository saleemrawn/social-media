import { DeleteObjectCommand, NoSuchKey, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import type { StorageConfig } from '../config.js';
import type { ObjectStorage } from './storage.js';

/** Keys are never reused (spec section 9), so browsers and CDNs may keep an object for good. */
const IMMUTABLE_CACHE_CONTROL = 'public, max-age=31536000, immutable';

/** What the driver needs from an S3 client: an `S3Client` fits, and tests pass a fake. */
export interface S3Sender {
  send(command: PutObjectCommand | DeleteObjectCommand): Promise<unknown>;
}

export interface S3StorageOptions {
  readonly client: S3Sender;
  readonly bucket: string;
  /** The bucket's public base URL, without a trailing slash. */
  readonly publicUrl: string;
}

type S3StorageConfig = Extract<StorageConfig, { driver: 's3' }>;

/** A client for any S3-compatible service: Supabase Storage, Cloudflare R2, B2, MinIO… */
export function createS3Client(config: S3StorageConfig): S3Client {
  return new S3Client({
    endpoint: config.endpoint,
    region: config.region,
    forcePathStyle: config.forcePathStyle,
    credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
  });
}

/**
 * Objects in an S3-compatible bucket (spec section 9), for production. The bucket serves them
 * itself from `publicUrl`, so the API mounts no `/uploads` route.
 */
export function createS3Storage({ client, bucket, publicUrl }: S3StorageOptions): ObjectStorage {
  return {
    async putObject(key, body, contentType) {
      await client.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          Body: body,
          ContentType: contentType,
          CacheControl: IMMUTABLE_CACHE_CONTROL,
        }),
      );
    },
    async deleteObject(key) {
      try {
        await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
      } catch (error) {
        // S3 and Supabase answer a missing key with 204, but not every compatible service does.
        if (!(error instanceof NoSuchKey)) throw error;
      }
    },
    publicUrl: (key) => `${publicUrl}/${key}`,
  };
}
