import { randomBytes } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { PrismaClient } from '../generated/prisma/client.js';
import { detectImageType } from './image-type.js';

export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
export const PHOTO_FILENAME = /^[a-f0-9]{32}\.(jpg|png|webp)$/;

export const PHOTO_ERRORS = {
  missing: 'Choose a photo to upload.',
  tooLarge: 'Photo must be 5 MB or smaller.',
  wrongType: 'Photo must be a JPEG, PNG or WebP image.',
} as const;

/**
 * Stores a new profile photo and points the owner at it. The previous file is
 * deleted only after the new one is saved, so a failure keeps the old photo.
 */
export async function savePhoto(
  prisma: PrismaClient,
  uploadDir: string,
  userId: number,
  bytes: Buffer,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (bytes.length > MAX_PHOTO_BYTES) return { ok: false, error: PHOTO_ERRORS.tooLarge };
  const type = detectImageType(bytes);
  if (!type) return { ok: false, error: PHOTO_ERRORS.wrongType };

  const filename = `${randomBytes(16).toString('hex')}.${type}`;
  await mkdir(uploadDir, { recursive: true });
  await writeFile(path.join(uploadDir, filename), bytes, { flag: 'wx' });

  const previous = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { photoFilename: true },
  });
  try {
    await prisma.user.update({ where: { id: userId }, data: { photoFilename: filename } });
  } catch (err) {
    await rm(path.join(uploadDir, filename), { force: true });
    throw err;
  }
  if (previous.photoFilename && PHOTO_FILENAME.test(previous.photoFilename)) {
    await rm(path.join(uploadDir, previous.photoFilename), { force: true });
  }
  return { ok: true };
}
