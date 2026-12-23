import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { createPrismaClient } from '../../src/db.js';
import { MAX_UPDATE_LENGTH } from '../../src/updates/updates.js';
import { signedInOwner } from '../helpers/connections.js';
import { submitForm } from '../helpers/http.js';
import { TOM } from '../helpers/owners.js';
import { resetDatabase } from '../helpers/reset-db.js';

const prisma = createPrismaClient();
const app = createApp({ prisma });

beforeEach(() => resetDatabase(prisma));
afterAll(() => prisma.$disconnect());

type Agent = Awaited<ReturnType<typeof signedInOwner>>;
const publish = (agent: Agent, text: string) => submitForm(agent, '/', '/updates', { text });

describe('publishing an update (R2)', () => {
  it('shows a compose box on the home page', async () => {
    const tom = await signedInOwner(app, TOM);
    const home = await tom.get('/');
    expect(home.text).toContain('action="/updates"');
    expect(home.text).toContain('name="text"');
    expect(home.text).toContain(
      'Nothing here yet. Post an update, or connect with other owners to see theirs.',
    );
  });

  it('publishes a text update and shows it in your feed', async () => {
    const tom = await signedInOwner(app, TOM);
    const res = await publish(tom, '  Whiskers caught a moth!\nVery proud.  ');
    expect(res.status).toBe(303);
    expect(res.headers.location).toBe('/');

    const [update] = await prisma.update.findMany();
    expect(update).toMatchObject({
      text: 'Whiskers caught a moth!\nVery proud.',
      status: 'published',
    });

    const home = await tom.get('/');
    expect(home.text).toContain('Your update has been posted.');
    expect(home.text).toContain('Whiskers caught a moth!\nVery proud.');
    expect(home.text).not.toContain('Pending review');
  });

  it('shows your updates newest first', async () => {
    const tom = await signedInOwner(app, TOM);
    for (const text of ['first', 'second', 'third']) await publish(tom, `Update ${text}`);
    const home = await tom.get('/');
    expect(home.text).toMatch(/Update third[\s\S]*Update second[\s\S]*Update first/);
  });

  it('escapes update text', async () => {
    const tom = await signedInOwner(app, TOM);
    await publish(tom, '<img src=x onerror=alert(1)>');
    const home = await tom.get('/');
    expect(home.text).not.toContain('<img src=x');
    expect(home.text).toContain('&lt;img src=x onerror=alert(1)&gt;');
  });

  it('needs a CSRF token and a signed-in owner', async () => {
    const tom = await signedInOwner(app, TOM);
    expect((await tom.post('/updates').type('form').send({ text: 'hi' })).status).toBe(403);
    expect((await request(app).post('/updates').type('form').send({ text: 'hi' })).status).toBe(
      403,
    );
    expect(await prisma.update.count()).toBe(0);
  });
});

describe('A4: an update containing only whitespace', () => {
  it.each([
    ['empty', ''],
    ['spaces', '     '],
    ['mixed whitespace', ' \n\t \r\n '],
  ])('is rejected with an explanation (%s) and no post is created', async (_label, text) => {
    const tom = await signedInOwner(app, TOM);
    const res = await publish(tom, text);
    expect(res.status).toBe(400);
    expect(res.text).toContain('Write something before posting. An update cannot be blank.');
    expect(await prisma.update.count()).toBe(0);
  });
});

describe('A18: the 2,000-character limit', () => {
  it(`accepts exactly ${MAX_UPDATE_LENGTH} characters`, async () => {
    const tom = await signedInOwner(app, TOM);
    const res = await publish(tom, 'a'.repeat(MAX_UPDATE_LENGTH));
    expect(res.status).toBe(303);
    expect(await prisma.update.count()).toBe(1);
  });

  it(`rejects ${MAX_UPDATE_LENGTH + 1} characters with an explanation and creates nothing`, async () => {
    const tom = await signedInOwner(app, TOM);
    const text = 'a'.repeat(MAX_UPDATE_LENGTH + 1);
    const res = await publish(tom, text);
    expect(res.status).toBe(400);
    expect(res.text).toContain('Updates can be at most 2,000 characters. This one has 2,001.');
    expect(res.text).toContain(text);
    expect(await prisma.update.count()).toBe(0);
  });

  it('counts an emoji as one character', async () => {
    const tom = await signedInOwner(app, TOM);
    const res = await publish(tom, '🐱'.repeat(MAX_UPDATE_LENGTH));
    expect(res.status).toBe(303);
  });

  it('counts after trimming surrounding whitespace', async () => {
    const tom = await signedInOwner(app, TOM);
    const res = await publish(tom, `   ${'a'.repeat(MAX_UPDATE_LENGTH)}   `);
    expect(res.status).toBe(303);
  });
});

describe('D7: likely spam is held for review', () => {
  it('saves the update as pending with reasons, and tells the author', async () => {
    const tom = await signedInOwner(app, TOM);
    const res = await publish(tom, 'Visit the casino at http://a.x http://b.x http://c.x');
    expect(res.status).toBe(303);
    const [update] = await prisma.update.findMany();
    expect(update?.status).toBe('pending');
    expect(JSON.parse(update?.spamReasons ?? '[]')).toEqual([
      'Too many links (3; the limit is 2).',
      'Contains a blocked phrase: "casino".',
    ]);
    const home = await tom.get('/');
    expect(home.text).toContain('Your update is waiting for review before others can see it.');
    expect(home.text).toContain('Pending review');
  });

  it("uses the author's recent updates for the duplicate and rate rules", async () => {
    const tom = await signedInOwner(app, TOM);
    await publish(tom, 'Same thing');
    await publish(tom, 'Same thing');
    const statuses = (await prisma.update.findMany({ orderBy: { id: 'asc' } })).map(
      (u) => u.status,
    );
    expect(statuses).toEqual(['published', 'pending']);
  });
});
