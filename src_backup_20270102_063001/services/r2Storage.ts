import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";

import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { randomUUID } from "node:crypto";
import path from "node:path";

function getR2Config() {
  const accountId = process.env.R2_ACCOUNT_ID;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
  const bucketName = process.env.R2_BUCKET_NAME;
  const endpoint =
    process.env.R2_ENDPOINT ||
    (accountId
      ? `https://${accountId}.r2.cloudflarestorage.com`
      : undefined);

  if (
    !accountId ||
    !accessKeyId ||
    !secretAccessKey ||
    !bucketName ||
    !endpoint
  ) {
    throw new Error("Cloudflare R2 environment variables are incomplete.");
  }

  return { accessKeyId, secretAccessKey, bucketName, endpoint };
}

let r2Client: S3Client | null = null;

function getR2Client(): S3Client {
  if (r2Client) return r2Client;

  const config = getR2Config();

  r2Client = new S3Client({
    region: "auto",
    endpoint: config.endpoint,
    forcePathStyle: true,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
  });

  return r2Client;
}

function getBucketName(): string {
  return getR2Config().bucketName;
}

function createStorageKey(
  folder: "thumbnails" | "previews" | "digital-products",
  originalName: string,
): string {
  const extension = path.extname(originalName).toLowerCase();
  return `${folder}/${randomUUID()}${extension}`;
}

export async function uploadToR2(
  file: Express.Multer.File,
  folder: "thumbnails" | "previews" | "digital-products",
): Promise<string> {
  const key = createStorageKey(folder, file.originalname);

  await getR2Client().send(
    new PutObjectCommand({
      Bucket: getBucketName(),
      Key: key,
      Body: file.buffer,
      ContentType: file.mimetype,
      ContentLength: file.size,
    }),
  );

  return key;
}

export async function getR2SignedUrl(
  key: string,
  expiresIn = 3600,
  downloadFileName?: string,
): Promise<string> {
  const command = new GetObjectCommand({
    Bucket: getBucketName(),
    Key: key,
    ...(downloadFileName
      ? {
          ResponseContentDisposition: `attachment; filename="${downloadFileName.replace(/["\\]/g, "")}"`,
        }
      : {}),
  });

  return getSignedUrl(getR2Client(), command, { expiresIn });
}

export async function deleteFromR2(key: string): Promise<void> {
  await getR2Client().send(
    new DeleteObjectCommand({
      Bucket: getBucketName(),
      Key: key,
    }),
  );
}