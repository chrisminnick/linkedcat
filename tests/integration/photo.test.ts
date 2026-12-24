import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { createPrismaClient } from '../../src/db.js';
import { PostgresPhotoStore } from '../../src/profiles/photo-store.js';
import { MAX_PHOTO_BYTES } from '../../src/profiles/photo.js';
import { csrfToken } from '../helpers/http.js';
import { registerOwnerViaForm, signIn, TOM } from '../helpers/owners.js';
import { resetDatabase } from '../helpers/reset-db.js';

const prisma = createPrismaClient();
const app = createApp({ prisma });
const fixture = (name: string) => readFileSync(`tests/fixtures/photos/${name}`);

beforeEach(() => resetDatabase(prisma));
afterAll(() => prisma.$disconnect());

const storedPhotos = async () =>
  (await prisma.photo.findMany({ select: { filename: true } })).map((p) => p.filename);

type Agent = Awaited<ReturnType<typeof registerOwnerViaForm>>;

async function signedIn(): Promise<Agent> {
  const agent = await registerOwnerViaForm(app);
  await signIn(agent);
  return agent;
}

async function upload(agent: Agent, bytes: Buffer, filename: string) {
  const token = await csrfToken(agent, '/profile/edit');
  return agent.post('/profile/photo').field('_csrf', token).attach('photo', bytes, filename);
}

const tom = () => prisma.user.findUniqueOrThrow({ where: { email: TOM.email } });

describe('A11: profile photo', () => {
  it.each([
    ['cat.jpg', '.jpg'],
    ['cat.png', '.png'],
    ['cat.webp', '.webp'],
  ])('accepts %s and shows it on the profile', async (name, ext) => {
    const agent = await signedIn();
    const res = await upload(agent, fixture(name), name);
    expect(res.status).toBe(303);
    expect(res.headers.location).toBe('/profile/edit?photo=1');

    const { photoFilename } = await tom();
    expect(photoFilename).toMatch(new RegExp(`^[a-f0-9]{32}\\${ext}$`));

    const page = await agent.get(res.headers.location ?? '');
    expect(page.text).toContain('Your photo has been updated.');
    expect(page.text).toContain(`src="/photos/${photoFilename}"`);

    const served = await agent.get(`/photos/${photoFilename}`);
    expect(served.status).toBe(200);
    expect((await sharp(served.body as Buffer).metadata()).width).toBe(64);
    // Names are random and never reused, so browsers may keep photos for good.
    expect(served.headers['cache-control']).toBe('private, max-age=31536000, immutable');
    expect(served.headers['content-type']).toBe(
      { '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' }[ext],
    );
    expect(served.headers['x-content-type-options']).toBe('nosniff');
  });

  it('shrinks large photos and removes hidden details such as where they were taken', async () => {
    const agent = await signedIn();
    const big = await sharp({
      create: { width: 3000, height: 2000, channels: 3, background: '#197d74' },
    })
      .withExif({ IFD0: { Copyright: 'secret-location' } })
      .jpeg()
      .toBuffer();
    expect(big.includes('secret-location')).toBe(true);
    expect((await upload(agent, big, 'big.jpg')).status).toBe(303);
    const served = (await agent.get(`/photos/${(await tom()).photoFilename}`)).body as Buffer;
    expect(await sharp(served).metadata()).toMatchObject({ width: 512, height: 341 });
    expect(served.includes('secret-location')).toBe(false);
  });

  it('turns sideways phone photos upright', async () => {
    const agent = await signedIn();
    const sideways = await sharp({
      create: { width: 300, height: 200, channels: 3, background: '#197d74' },
    })
      .withMetadata({ orientation: 6 })
      .jpeg()
      .toBuffer();
    await upload(agent, sideways, 'phone.jpg');
    const served = (await agent.get(`/photos/${(await tom()).photoFilename}`)).body as Buffer;
    expect(await sharp(served).metadata()).toMatchObject({ width: 200, height: 300 });
  });

  it('rejects a damaged image and explains why', async () => {
    const agent = await signedIn();
    const res = await upload(agent, fixture('cat.png').subarray(0, 60), 'cat.png');
    expect(res.status).toBe(400);
    expect(res.text).toContain('Photo must be a JPEG, PNG or WebP image.');
    expect(await storedPhotos()).toEqual([]);
  });

  it('names the file by its real type, not the uploaded name', async () => {
    const agent = await signedIn();
    await upload(agent, fixture('really-a-png.jpg'), 'really-a-png.jpg');
    expect((await tom()).photoFilename).toMatch(/\.png$/);
  });

  it(`accepts a photo of exactly ${MAX_PHOTO_BYTES} bytes`, async () => {
    const agent = await signedIn();
    const bytes = Buffer.alloc(MAX_PHOTO_BYTES);
    fixture('cat.jpg').copy(bytes);
    expect((await upload(agent, bytes, 'big.jpg')).status).toBe(303);
  });

  it('replaces the previous photo and deletes it', async () => {
    const agent = await signedIn();
    await upload(agent, fixture('cat.jpg'), 'cat.jpg');
    const first = (await tom()).photoFilename ?? '';
    await upload(agent, fixture('cat.png'), 'cat.png');
    const second = (await tom()).photoFilename ?? '';
    expect(second).not.toBe(first);
    expect(await storedPhotos()).toEqual([second]);
  });

  it.each([
    [
      'a text file named .png',
      () => fixture('not-an-image.png'),
      'not-an-image.png',
      'Photo must be a JPEG, PNG or WebP image.',
    ],
    [
      'a file over 5 MB',
      () => {
        const bytes = Buffer.alloc(MAX_PHOTO_BYTES + 1);
        fixture('cat.jpg').copy(bytes);
        return bytes;
      },
      'huge.jpg',
      'Photo must be 5 MB or smaller.',
    ],
  ])(
    'rejects %s, explains why, and keeps the previous photo (D13)',
    async (_label, bytes, name, message) => {
      const agent = await signedIn();
      await upload(agent, fixture('cat.webp'), 'cat.webp');
      const before = (await tom()).photoFilename;

      const res = await upload(agent, bytes(), name);
      expect(res.status).toBe(400);
      expect(res.text).toContain(message);
      expect(res.text).toContain(`src="/photos/${before}"`);
      expect((await tom()).photoFilename).toBe(before);
      expect(await storedPhotos()).toEqual([before]);
    },
  );

  it('asks for a file when none is chosen', async () => {
    const agent = await signedIn();
    const token = await csrfToken(agent, '/profile/edit');
    const res = await agent.post('/profile/photo').field('_csrf', token);
    expect(res.status).toBe(400);
    expect(res.text).toContain('Choose a photo to upload.');
  });

  it('refuses an upload without a CSRF token', async () => {
    const agent = await signedIn();
    const res = await agent.post('/profile/photo').attach('photo', fixture('cat.jpg'), 'cat.jpg');
    expect(res.status).toBe(403);
    expect((await tom()).photoFilename).toBeNull();
    expect(await storedPhotos()).toEqual([]);
  });

  it('refuses uploads from signed-out visitors', async () => {
    const agent = request.agent(app);
    const token = await csrfToken(agent, '/sign-in');
    const res = await agent
      .post('/profile/photo')
      .field('_csrf', token)
      .attach('photo', fixture('cat.jpg'), 'cat.jpg');
    expect(res.status).toBe(303);
    expect(res.headers.location).toMatch(/^\/sign-in/);
    expect(await storedPhotos()).toEqual([]);
  });

  it('does not let a multipart body skip CSRF on other routes', async () => {
    const agent = await signedIn();
    const res = await agent.post('/profile/edit').field('displayName', 'Hacked');
    expect(res.status).toBe(403);
    expect((await tom()).displayName).toBe('Tom');
  });

  it('keeps the old photo when saving the new one fails', async () => {
    const agent = await signedIn();
    await upload(agent, fixture('cat.jpg'), 'cat.jpg');
    const before = (await tom()).photoFilename;

    const photos = new PostgresPhotoStore(prisma);
    photos.save = () => Promise.reject(new Error('storage is down'));
    const broken = request.agent(createApp({ prisma, photos }));
    await signIn(broken);
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await upload(broken, fixture('cat.png'), 'cat.png');
    quiet.mockRestore();
    expect(res.status).toBe(500);
    expect((await tom()).photoFilename).toBe(before);
    expect(await storedPhotos()).toEqual([before]);
  });

  it('answers a repeat request with 304', async () => {
    const agent = await signedIn();
    await upload(agent, fixture('cat.jpg'), 'cat.jpg');
    const url = `/photos/${(await tom()).photoFilename}`;
    const first = await agent.get(url);
    const again = await agent.get(url).set('If-None-Match', first.headers.etag ?? 'none');
    expect(again.status).toBe(304);
  });

  it('keeps photos when the app restarts', async () => {
    const agent = await signedIn();
    await upload(agent, fixture('cat.jpg'), 'cat.jpg');
    const restarted = request.agent(createApp({ prisma }));
    await signIn(restarted);
    const served = await restarted.get(`/photos/${(await tom()).photoFilename}`);
    expect(served.status).toBe(200);
    expect((await sharp(served.body as Buffer).metadata()).width).toBe(64);
  });

  it('serves photos only to signed-in owners and only by exact name', async () => {
    const agent = await signedIn();
    await upload(agent, fixture('cat.jpg'), 'cat.jpg');
    const name = (await tom()).photoFilename ?? '';
    expect((await request(app).get(`/photos/${name}`)).status).toBe(303);
    for (const bad of [
      '../package.json',
      '..%2Fpackage.json',
      'missing0000000000000000000000000.jpg',
      'x.html',
    ]) {
      expect((await agent.get(`/photos/${bad}`)).status).toBe(404);
    }
  });
});
