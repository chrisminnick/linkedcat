import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { createPrismaClient } from '../../src/db.js';
import {
  MIA,
  answerRequest,
  disconnect,
  idOf,
  pendingRequest,
  requestConnection,
  signedInOwner,
} from '../helpers/connections.js';
import { submitForm } from '../helpers/http.js';
import { TOM, type OwnerCredentials } from '../helpers/owners.js';
import { resetDatabase } from '../helpers/reset-db.js';

const prisma = createPrismaClient();
const app = createApp({ prisma });
const ZOE: OwnerCredentials = {
  email: 'zoe@example.com',
  password: 'Zoomies12',
  displayName: 'Zoe',
};

beforeEach(() => resetDatabase(prisma));
afterAll(() => prisma.$disconnect());

type Agent = Awaited<ReturnType<typeof signedInOwner>>;
const post = (agent: Agent, text: string) => submitForm(agent, '/', '/updates', { text });
const feedTexts = async (agent: Agent, page = 1) =>
  [
    ...(await agent.get(`/?page=${page}`)).text.matchAll(
      /<p class="update-text"[^>]*>([^<]*)<\/p>/g,
    ),
  ].map((m) => m[1]);

async function setup() {
  const tom = await signedInOwner(app, TOM);
  const mia = await signedInOwner(app, MIA);
  return { tom, mia, tomId: await idOf(prisma, TOM), miaId: await idOf(prisma, MIA) };
}

async function connectTomAndMia(o: Awaited<ReturnType<typeof setup>>) {
  await requestConnection(o.tom, o.miaId);
  await answerRequest(o.mia, (await pendingRequest(prisma, o.tomId, o.miaId))?.id ?? 0, 'approve');
}

/** Gives updates distinct, ordered timestamps without waiting. */
async function backdate(text: string, minutesAgo: number) {
  const u = await prisma.update.findFirstOrThrow({ where: { text } });
  await prisma.update.update({
    where: { id: u.id },
    data: { createdAt: new Date(Date.now() - minutesAgo * 60_000) },
  });
}

describe('A2: a connected owner sees an update in their feed', () => {
  it('after approval, Tom posts; Mia refreshes her feed and sees the same update', async () => {
    const o = await setup();
    await connectTomAndMia(o);
    await post(o.tom, 'Whiskers learned to fetch!');
    const miaFeed = await o.mia.get('/');
    expect(miaFeed.text).toContain('Whiskers learned to fetch!');
    expect(miaFeed.text).toContain(`href="/owners/${o.tomId}">Tom</a>`);
    const stored = await prisma.update.findFirstOrThrow();
    expect(miaFeed.text).toContain(`datetime="${stored.createdAt.toISOString()}"`);
  });
});

describe('A20: who appears in the feed', () => {
  it('is strictly newest first and includes your own updates', async () => {
    const o = await setup();
    await connectTomAndMia(o);
    await post(o.tom, 'Tom old');
    await post(o.mia, 'Mia middle');
    await post(o.tom, 'Tom new');
    await backdate('Tom old', 30);
    await backdate('Mia middle', 20);
    await backdate('Tom new', 10);
    expect(await feedTexts(o.mia)).toEqual(['Tom new', 'Mia middle', 'Tom old']);
    expect(await feedTexts(o.tom)).toEqual(['Tom new', 'Mia middle', 'Tom old']);
  });

  it("shows a new connection's older updates once approved, and hides them after a disconnect", async () => {
    const o = await setup();
    await post(o.tom, 'Posted before we connected');
    expect(await feedTexts(o.mia)).toEqual([]);
    await connectTomAndMia(o);
    expect(await feedTexts(o.mia)).toEqual(['Posted before we connected']);
    await disconnect(o.mia, o.tomId);
    expect(await feedTexts(o.mia)).toEqual([]);
    expect(await feedTexts(o.tom)).toEqual(['Posted before we connected']);
  });

  it('never shows updates from owners who are not connected, pending or denied', async () => {
    const o = await setup();
    const zoe = await signedInOwner(app, ZOE);
    const zoeId = await idOf(prisma, ZOE);
    await post(zoe, 'Zoe not connected');
    await post(o.tom, 'Tom pending');
    await requestConnection(o.tom, o.miaId);
    expect(await feedTexts(o.mia)).toEqual([]);
    expect(await feedTexts(o.tom)).toEqual(['Tom pending']);

    await requestConnection(zoe, o.miaId);
    await answerRequest(o.mia, (await pendingRequest(prisma, zoeId, o.miaId))?.id ?? 0, 'deny');
    expect(await feedTexts(o.mia)).toEqual([]);
  });

  it('shows held updates only to their author, marked pending review', async () => {
    const o = await setup();
    await connectTomAndMia(o);
    await post(o.tom, 'casino tonight');
    expect((await prisma.update.findFirstOrThrow()).status).toBe('pending');
    expect(await feedTexts(o.mia)).toEqual([]);
    const tomFeed = await o.tom.get('/');
    expect(tomFeed.text).toContain('casino tonight');
    expect(tomFeed.text).toContain('Pending review');
  });

  it('pages the feed 20 at a time', async () => {
    const o = await setup();
    await connectTomAndMia(o);
    for (let i = 1; i <= 23; i++) {
      await prisma.update.create({
        data: {
          authorId: i % 2 ? o.tomId : o.miaId,
          text: `Post ${String(i).padStart(2, '0')}`,
          createdAt: new Date(Date.now() - (100 - i) * 60_000),
        },
      });
    }
    const first = await feedTexts(o.mia);
    expect(first).toHaveLength(20);
    expect(first[0]).toBe('Post 23');
    expect((await o.mia.get('/')).text).toContain('href="/?page=2">Older updates</a>');
    expect(await feedTexts(o.mia, 2)).toEqual(['Post 03', 'Post 02', 'Post 01']);
    expect((await o.mia.get('/?page=2')).text).toContain('href="/?page=1">Newer updates</a>');
  });

  it('says so when the feed is empty', async () => {
    const o = await setup();
    expect((await o.mia.get('/')).text).toContain(
      'Nothing here yet. Post an update, or connect with other owners to see theirs.',
    );
  });
});

describe('A19 (feed part): a deleted update is gone from every feed', () => {
  it('disappears from the author and connection feeds', async () => {
    const o = await setup();
    await connectTomAndMia(o);
    await post(o.tom, 'Short-lived update');
    expect(await feedTexts(o.mia)).toEqual(['Short-lived update']);
    const u = await prisma.update.findFirstOrThrow();
    await submitForm(o.tom, '/', `/updates/${u.id}/delete`, {});
    expect(await feedTexts(o.mia)).toEqual([]);
    expect(await feedTexts(o.tom)).toEqual([]);
  });
});
