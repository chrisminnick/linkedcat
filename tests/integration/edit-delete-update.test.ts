import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { createPrismaClient } from '../../src/db.js';
import { MIA, signedInOwner } from '../helpers/connections.js';
import { submitForm } from '../helpers/http.js';
import { TOM } from '../helpers/owners.js';
import { resetDatabase } from '../helpers/reset-db.js';

const prisma = createPrismaClient();
const app = createApp({ prisma });

beforeEach(() => resetDatabase(prisma));
afterAll(() => prisma.$disconnect());

type Agent = Awaited<ReturnType<typeof signedInOwner>>;

async function tomPosts(text = 'Original text') {
  const tom = await signedInOwner(app, TOM);
  await submitForm(tom, '/', '/updates', { text });
  const update = await prisma.update.findFirstOrThrow();
  return { tom, id: update.id };
}

const edit = (agent: Agent, id: number, text: string) =>
  submitForm(agent, `/updates/${id}/edit`, `/updates/${id}/edit`, { text });
const remove = (agent: Agent, id: number) => submitForm(agent, '/', `/updates/${id}/delete`, {});

describe('A19: editing your own update', () => {
  it('shows Edit and Delete on your own updates only', async () => {
    const { tom, id } = await tomPosts();
    const home = await tom.get('/');
    expect(home.text).toContain(`href="/updates/${id}/edit"`);
    expect(home.text).toContain(`action="/updates/${id}/delete"`);
  });

  it('shows the edit form with the current text', async () => {
    const { tom, id } = await tomPosts('Original text');
    const page = await tom.get(`/updates/${id}/edit`);
    expect(page.status).toBe(200);
    expect(page.text).toMatch(/<textarea[^>]*>Original text<\/textarea>/);
  });

  it('saves the new text', async () => {
    const { tom, id } = await tomPosts();
    const res = await edit(tom, id, '  Edited text  ');
    expect(res.status).toBe(303);
    expect(res.headers.location).toBe('/');
    expect(await prisma.update.findUniqueOrThrow({ where: { id } })).toMatchObject({
      text: 'Edited text',
      status: 'published',
    });
    const home = await tom.get('/');
    expect(home.text).toContain('Your update has been saved.');
    expect(home.text).toContain('Edited text');
    expect(home.text).not.toContain('Original text');
  });

  it.each([
    ['whitespace only', '   ', 'Write something before posting. An update cannot be blank.'],
    [
      'over 2,000 characters',
      'x'.repeat(2001),
      'Updates can be at most 2,000 characters. This one has 2,001.',
    ],
  ])('rejects %s like a new update and keeps the old text', async (_label, text, message) => {
    const { tom, id } = await tomPosts();
    const res = await edit(tom, id, text);
    expect(res.status).toBe(400);
    expect(res.text).toContain(message);
    expect((await prisma.update.findUniqueOrThrow({ where: { id } })).text).toBe('Original text');
  });

  it('re-runs the spam check (N6) and holds a spammy edit for review', async () => {
    const { tom, id } = await tomPosts();
    await edit(tom, id, 'casino casino');
    const update = await prisma.update.findUniqueOrThrow({ where: { id } });
    expect(update.status).toBe('pending');
    expect(JSON.parse(update.spamReasons ?? '[]')).toContain(
      'Contains a blocked phrase: "casino".',
    );
    expect((await tom.get('/')).text).toContain(
      'Your update is waiting for review before others can see it.',
    );
  });

  it('does not count the update being edited as a duplicate of itself', async () => {
    const { tom, id } = await tomPosts('Same words');
    await edit(tom, id, 'Same words');
    expect((await prisma.update.findUniqueOrThrow({ where: { id } })).status).toBe('published');
  });

  it('publishes a held update once its edited text passes the check', async () => {
    const { tom, id } = await tomPosts('casino night');
    expect((await prisma.update.findUniqueOrThrow({ where: { id } })).status).toBe('pending');
    await edit(tom, id, 'Quiz night at the shelter');
    const update = await prisma.update.findUniqueOrThrow({ where: { id } });
    expect(update).toMatchObject({ status: 'published', spamReasons: null });
  });
});

describe('A19: deleting your own update', () => {
  it('removes it from your feed and the database', async () => {
    const { tom, id } = await tomPosts('Delete me');
    const res = await remove(tom, id);
    expect(res.status).toBe(303);
    expect(await prisma.update.count()).toBe(0);
    const home = await tom.get('/');
    expect(home.text).toContain('Your update has been deleted.');
    expect(home.text).not.toContain('Delete me');
  });
});

describe("A19 / D13: someone else's update", () => {
  it('cannot be edited or deleted, and nothing changes', async () => {
    const { id } = await tomPosts('Tom wrote this');
    const mia = await signedInOwner(app, MIA);
    expect((await mia.get(`/updates/${id}/edit`)).status).toBe(403);
    const editRes = await submitForm(mia, '/', `/updates/${id}/edit`, { text: 'Mia was here' });
    expect(editRes.status).toBe(403);
    expect(editRes.text).toContain('You can only change your own updates.');
    expect((await remove(mia, id)).status).toBe(403);
    expect((await prisma.update.findUniqueOrThrow({ where: { id } })).text).toBe('Tom wrote this');
    expect((await mia.get('/')).text).not.toContain(`href="/updates/${id}/edit"`);
  });

  it('an unknown update is not found', async () => {
    const tom = await signedInOwner(app, TOM);
    expect((await tom.get('/updates/99999/edit')).status).toBe(404);
    expect((await remove(tom, 99999)).status).toBe(404);
  });

  it('edits and deletes need a CSRF token', async () => {
    const { tom, id } = await tomPosts();
    expect((await tom.post(`/updates/${id}/edit`).type('form').send({ text: 'x' })).status).toBe(
      403,
    );
    expect((await tom.post(`/updates/${id}/delete`).type('form').send({})).status).toBe(403);
    expect((await prisma.update.findUniqueOrThrow({ where: { id } })).text).toBe('Original text');
  });
});
