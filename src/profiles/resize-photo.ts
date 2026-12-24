import sharp from 'sharp';
import type { ImageType } from './image-type.js';

/** Photos are shown at 160 pixels or less; this leaves room for sharp screens. */
export const PHOTO_SIZE = 512;
/** Enough for a 50-megapixel phone camera, but not for a file built to exhaust memory. */
const MAX_PIXELS = 64_000_000;

// The hosted server has little memory, so keep no cache and use one thread per image.
sharp.cache(false);
sharp.concurrency(1);

/**
 * Shrinks a photo and turns it upright. Re-encoding also drops its metadata,
 * which can include where it was taken. Returns null if it cannot be read.
 */
export async function resizePhoto(bytes: Buffer, type: ImageType): Promise<Buffer | null> {
  try {
    return await sharp(bytes, { limitInputPixels: MAX_PIXELS })
      .rotate()
      .resize(PHOTO_SIZE, PHOTO_SIZE, { fit: 'inside', withoutEnlargement: true })
      .toFormat(type === 'jpg' ? 'jpeg' : type)
      .toBuffer();
  } catch {
    return null;
  }
}
