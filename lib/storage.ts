import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { randomUUID } from 'node:crypto';

import { env } from '@/lib/env';

/**
 * Yandex Object Storage (S3-совместимый). Здесь только отчёты брокеров:
 * CSV/XLSX складываем в бакет, в БД держим ключ объекта и метаданные.
 */
let client: S3Client | null = null;

function s3(): S3Client {
  if (client) return client;
  if (!env.YC_STORAGE_ACCESS_KEY_ID || !env.YC_STORAGE_SECRET_ACCESS_KEY) {
    throw new Error('Object Storage credentials are not configured (YC_STORAGE_*)');
  }
  client = new S3Client({
    endpoint: env.YC_STORAGE_ENDPOINT,
    region: env.YC_STORAGE_REGION,
    forcePathStyle: true, // обязателен для Yandex Object Storage
    credentials: {
      accessKeyId: env.YC_STORAGE_ACCESS_KEY_ID,
      secretAccessKey: env.YC_STORAGE_SECRET_ACCESS_KEY,
    },
  });
  return client;
}

export function reportObjectKey(userId: string, filename: string): string {
  const year = new Date().getUTCFullYear();
  const safe = filename.replace(/[^\w.\-\u0400-\u04FF]/g, '_').slice(0, 120);
  return `reports/${userId}/${year}/${randomUUID()}-${safe}`;
}

/** Presigned PUT: браузер грузит файл напрямую, минуя Node-процесс. */
export async function createUploadUrl(key: string, contentType: string, expiresIn = 900): Promise<string> {
  const command = new PutObjectCommand({
    Bucket: env.YC_STORAGE_BUCKET,
    Key: key,
    ContentType: contentType,
  });
  return getSignedUrl(s3(), command, { expiresIn });
}

/** Временная ссылка на скачивание отчёта. */
export async function createDownloadUrl(key: string, expiresIn = 300): Promise<string> {
  const command = new GetObjectCommand({ Bucket: env.YC_STORAGE_BUCKET, Key: key });
  return getSignedUrl(s3(), command, { expiresIn });
}
