import { randomBytes } from 'node:crypto';
import type { PrismaClient } from '../generated/prisma/client.js';
import { detectImageType } from './image-type.js';
import type { PhotoStore } from './photo-store.js';
import { resizePhoto } from './resize-photo.js';

export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
export const PHOTO_FILENAME = /^[a-f0-9]{32}\.(jpg|png|webp)$/;

export const PHOTO_ERRORS = {
  missing: 'Choose a photo to upload.',
  tooLarge: 'Photo must be 5 MB or smaller.',
  wrongType: 'Photo must be a JPEG, PNG or WebP image.',
} as const;

/**
 * Stores a new profile photo and points the owner at it. The previous one is
 * deleted only after the new one is saved, so a failure keeps the old photo.
 */
export async function savePhoto(
  prisma: PrismaClient,
  photos: PhotoStore,
  userId: number,
  bytes: Buffer,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (bytes.length > MAX_PHOTO_BYTES) return { ok: false, error: PHOTO_ERRORS.tooLarge };
  const type = detectImageType(bytes);
  if (!type) return { ok: false, error: PHOTO_ERRORS.wrongType };

  const resized = await resizePhoto(bytes, type);
  if (!resized) return { ok: false, error: PHOTO_ERRORS.wrongType };

  const filename = `${randomBytes(16).toString('hex')}.${type}`;
  await photos.save(filename, resized);

  const previous = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { photoFilename: true },
  });
  try {
    await prisma.user.update({ where: { id: userId }, data: { photoFilename: filename } });
  } catch (err) {
    await photos.remove(filename);
    throw err;
  }
  if (previous.photoFilename && PHOTO_FILENAME.test(previous.photoFilename)) {
    await photos.remove(previous.photoFilename);
  }
  return { ok: true };
}
