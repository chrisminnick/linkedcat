import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createAdmin } from '../../src/accounts/admin.js';
import { createApp } from '../../src/app.js';
import { createPrismaClient } from '../../src/db.js';
import { seedCategories } from '../../src/listings/categories.js';
import {
  MIA,
  answerRequest,
  idOf,
  pendingRequest,
  requestConnection,
  signedInOwner,
} from '../helpers/connections.js';
import { submitForm } from '../helpers/http.js';
import { categoryId, createListing } from '../helpers/listings.js';
import { signIn, TOM } from '../helpers/owners.js';
import { resetDatabase } from '../helpers/reset-db.js';

const prisma = createPrismaClient();
const app = createApp({ prisma });
const ADA = { email: 'ada@example.com', password: 'Admin1234', displayName: 'Ada' };
const QUEUE = '/admin/moderation';

beforeEach(async () => {
  await resetDatabase(prisma);
  await seedCategories(prisma);
});
afterAll(() => prisma.$disconnect());

type Agent = Awaited<ReturnType<typeof signedInOwner>>;

async function heldContent() {
  const tom = await signedInOwner(app, TOM);
  const mia = await signedInOwner(app, MIA);
  const tomId = await idOf(prisma, TOM);
  const miaId = await idOf(prisma, MIA);
  await requestConnection(tom, miaId);
  await answerRequest(mia, (await pendingRequest(prisma, tomId, miaId))?.id ?? 0, 'approve');

  await submitForm(tom, '/', '/updates', { text: 'Win at the casino tonight' });
  await submitForm(tom, '/', '/updates', { text: 'Whiskers had a nap' });
  await createListing(tom, {
    name: 'Cheap viagra for cats',
    categoryId: String(await categoryId(prisma, 'Health & supplements')),
    description: 'Totally legit.',
    state: '',
    city: '',
    url: '',
  });
  await createAdmin(prisma, ADA);
  const ada = request.agent(app);
  await signIn(ada, ADA);
  return {
    tom,
    mia,
    ada,
    tomId,
    update: await prisma.update.findFirstOrThrow({ where: { status: 'pending' } }),
    published: await prisma.update.findFirstOrThrow({ where: { status: 'published' } }),
    listing: await prisma.listing.findFirstOrThrow(),
  };
}

const act = (agent: Agent, path: string) => submitForm(agent, QUEUE, path, {});

describe('A26: the moderation queue', () => {
  it('lists held updates and listings with their author and the reasons', async () => {
    const { ada, update, listing, tomId } = await heldContent();
    expect(listing.status).toBe('pending');
    const page = await ada.get(QUEUE);
    expect(page.status).toBe(200);
    expect(page.text).toContain('Win at the casino tonight');
    expect(page.text).toContain('Cheap viagra for cats');
    expect(page.text).not.toContain('Whiskers had a nap');
    expect(page.text).toContain('Contains a blocked phrase: &#34;casino&#34;.');
    expect(page.text).toContain('Contains a blocked phrase: &#34;viagra&#34;.');
    expect(page.text).toContain(`<a href="/owners/${tomId}">Tom</a>`);
    expect(page.text).toContain(`action="${QUEUE}/updates/${update.id}/approve"`);
    expect(page.text).toContain(`action="${QUEUE}/listings/${listing.id}/reject"`);
    expect((await ada.get('/admin/owners')).text).toContain(`href="${QUEUE}">Moderation (2)</a>`);
  });

  it('held content is shown as pending to its author and hidden from other owners', async () => {
    const { tom, mia, listing } = await heldContent();
    expect((await tom.get('/')).text).toContain('Pending review');
    expect((await mia.get('/')).text).not.toContain('Win at the casino tonight');
    expect((await mia.get(`/listings/${listing.id}`)).status).toBe(404);
    expect((await mia.get('/listings')).text).not.toContain('Cheap viagra for cats');
  });

  it('approving publishes the update to connections and clears the reasons', async () => {
    const { ada, mia, update } = await heldContent();
    const res = await act(ada, `${QUEUE}/updates/${update.id}/approve`);
    expect(res.status).toBe(303);
    expect(await prisma.update.findUniqueOrThrow({ where: { id: update.id } })).toMatchObject({
      status: 'published',
      spamReasons: null,
    });
    expect((await mia.get('/')).text).toContain('Win at the casino tonight');
    const queue = await ada.get(QUEUE);
    expect(queue.text).toContain('Approved. It is now visible.');
    expect(queue.text).not.toContain('Win at the casino tonight');
  });

  it('approving a listing makes it visible to other owners', async () => {
    const { ada, mia, listing } = await heldContent();
    await act(ada, `${QUEUE}/listings/${listing.id}/approve`);
    expect((await mia.get(`/listings/${listing.id}`)).status).toBe(200);
    expect((await mia.get('/listings')).text).toContain('Cheap viagra for cats');
  });

  it('rejecting deletes the update or listing', async () => {
    const { ada, update, listing } = await heldContent();
    expect((await act(ada, `${QUEUE}/updates/${update.id}/reject`)).status).toBe(303);
    expect((await act(ada, `${QUEUE}/listings/${listing.id}/reject`)).status).toBe(303);
    expect(await prisma.update.count({ where: { id: update.id } })).toBe(0);
    expect(await prisma.listing.count()).toBe(0);
    const queue = await ada.get(QUEUE);
    expect(queue.text).toContain('Rejected and deleted.');
    expect(queue.text).toContain('Nothing is waiting for review.');
  });

  it('returns not found for unknown or already published items', async () => {
    const { ada, published } = await heldContent();
    expect((await act(ada, `${QUEUE}/updates/99999/approve`)).status).toBe(404);
    expect((await act(ada, `${QUEUE}/listings/abc/reject`)).status).toBe(404);
    expect((await act(ada, `${QUEUE}/updates/${published.id}/reject`)).status).toBe(404);
    expect(await prisma.update.count({ where: { id: published.id } })).toBe(1);
  });
});

describe('A26 / D13: only admins moderate', () => {
  it('forbids owners from the queue and its actions; nothing changes', async () => {
    const { tom, update, listing } = await heldContent();
    expect((await tom.get(QUEUE)).status).toBe(403);
    expect((await submitForm(tom, '/', `${QUEUE}/updates/${update.id}/approve`, {})).status).toBe(
      403,
    );
    expect((await submitForm(tom, '/', `${QUEUE}/listings/${listing.id}/reject`, {})).status).toBe(
      403,
    );
    expect((await prisma.update.findUniqueOrThrow({ where: { id: update.id } })).status).toBe(
      'pending',
    );
    expect(await prisma.listing.count()).toBe(1);
  });

  it('needs a CSRF token', async () => {
    const { ada, update } = await heldContent();
    expect(
      (await ada.post(`${QUEUE}/updates/${update.id}/approve`).type('form').send({})).status,
    ).toBe(403);
    expect((await prisma.update.findUniqueOrThrow({ where: { id: update.id } })).status).toBe(
      'pending',
    );
  });
});
