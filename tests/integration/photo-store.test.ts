import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createPrismaClient } from '../../src/db.js';
import { PostgresPhotoStore } from '../../src/profiles/photo-store.js';
import { resetDatabase } from '../helpers/reset-db.js';

const prisma = createPrismaClient();
const store = new PostgresPhotoStore(prisma);

beforeEach(() => resetDatabase(prisma));
afterAll(() => prisma.$disconnect());

describe('PostgresPhotoStore', () => {
  it('returns exactly the bytes saved', async () => {
    const bytes = Buffer.from(Array.from({ length: 256 }, (_, i) => i));
    await store.save('a.jpg', bytes);
    const read = await store.read('a.jpg');
    expect(Buffer.isBuffer(read)).toBe(true);
    expect(read?.equals(bytes)).toBe(true);
  });

  it('returns null for an unknown photo', async () => {
    expect(await store.read('missing.jpg')).toBeNull();
  });

  it('refuses to overwrite a photo', async () => {
    await store.save('a.jpg', Buffer.from('first'));
    await expect(store.save('a.jpg', Buffer.from('second'))).rejects.toThrow();
    expect((await store.read('a.jpg'))?.toString()).toBe('first');
  });

  it('removes a photo, and ignores a missing one', async () => {
    await store.save('a.jpg', Buffer.from('x'));
    await store.remove('a.jpg');
    expect(await store.read('a.jpg')).toBeNull();
    await expect(store.remove('a.jpg')).resolves.toBeUndefined();
  });
});
