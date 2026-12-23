import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { areConnected, connect } from '../../src/connections/connections.js';
import { createPrismaClient } from '../../src/db.js';
import { MIA, idOf, requestConnection, signedInOwner } from '../helpers/connections.js';
import { submitForm } from '../helpers/http.js';
import { TOM } from '../helpers/owners.js';
import { resetDatabase } from '../helpers/reset-db.js';

const prisma = createPrismaClient();
const app = createApp({ prisma });

beforeEach(() => resetDatabase(prisma));
afterAll(() => prisma.$disconnect());

async function tomAndMia() {
  const tom = await signedInOwner(app, TOM);
  const mia = await signedInOwner(app, MIA);
  return { tom, mia, tomId: await idOf(prisma, TOM), miaId: await idOf(prisma, MIA) };
}

describe('A1 (pending step): sending a connection request', () => {
  it('shows a Request connection button on another owner profile', async () => {
    const { tom, miaId } = await tomAndMia();
    const page = await tom.get(`/owners/${miaId}`);
    expect(page.text).toContain(`action="/owners/${miaId}/connect"`);
    expect(page.text).toContain('Request connection');
  });

  it('creates a pending request, not a connection', async () => {
    const { tom, tomId, miaId } = await tomAndMia();
    const res = await requestConnection(tom, miaId);
    expect(res.status).toBe(303);
    expect(res.headers.location).toBe(`/owners/${miaId}?requested=1`);

    expect(await prisma.connectionRequest.count()).toBe(1);
    expect(await prisma.connectionRequest.findFirst()).toMatchObject({
      requesterId: tomId,
      recipientId: miaId,
    });
    expect(await prisma.connection.count()).toBe(0);
    expect(await areConnected(prisma, tomId, miaId)).toBe(false);
  });

  it('shows the pending state to both owners', async () => {
    const { tom, mia, tomId, miaId } = await tomAndMia();
    await requestConnection(tom, miaId);

    const tomView = await tom.get(`/owners/${miaId}?requested=1`);
    expect(tomView.text).toContain('Your connection request has been sent.');
    expect(tomView.text).toContain('Request sent, waiting for Mia to reply.');
    expect(tomView.text).not.toContain(`action="/owners/${miaId}/connect"`);

    const miaView = await mia.get(`/owners/${tomId}`);
    expect(miaView.text).toContain('Tom has asked to connect with you.');
    expect(miaView.text).not.toContain('>Connected<');
  });

  it('allows a request in the other direction while one is pending (D11)', async () => {
    const { tom, mia, tomId, miaId } = await tomAndMia();
    await requestConnection(tom, miaId);
    const res = await requestConnection(mia, tomId);
    expect(res.status).toBe(303);
    expect(await prisma.connectionRequest.count()).toBe(2);
    expect(await prisma.connection.count()).toBe(0);
  });

  it('shows Connected, with no request button, once owners are connected', async () => {
    const { tom, tomId, miaId } = await tomAndMia();
    await connect(prisma, tomId, miaId);
    const page = await tom.get(`/owners/${miaId}`);
    expect(page.text).toContain('You are connected with Mia.');
    expect(page.text).not.toContain(`action="/owners/${miaId}/connect"`);
  });
});

describe('A14: refused connection requests create nothing', () => {
  it('refuses a request to yourself, and shows no button on your own profile', async () => {
    const { tom, tomId } = await tomAndMia();
    expect((await tom.get(`/owners/${tomId}`)).text).not.toContain('/connect"');
    const res = await requestConnection(tom, tomId);
    expect(res.status).toBe(400);
    expect(res.text).toContain('You cannot send a connection request to yourself.');
    expect(await prisma.connectionRequest.count()).toBe(0);
  });

  it('refuses a duplicate pending request', async () => {
    const { tom, miaId } = await tomAndMia();
    await requestConnection(tom, miaId);
    const res = await requestConnection(tom, miaId);
    expect(res.status).toBe(400);
    expect(res.text).toContain('You have already sent Mia a connection request.');
    expect(await prisma.connectionRequest.count()).toBe(1);
  });

  it('refuses a request to an owner you are already connected to, from either side', async () => {
    const { tom, mia, tomId, miaId } = await tomAndMia();
    await connect(prisma, tomId, miaId);
    for (const [agent, id, name] of [
      [tom, miaId, 'Mia'],
      [mia, tomId, 'Tom'],
    ] as const) {
      const res = await requestConnection(agent, id);
      expect(res.status).toBe(400);
      expect(res.text).toContain(`You are already connected with ${name}.`);
    }
    expect(await prisma.connectionRequest.count()).toBe(0);
  });

  it('refuses a request to an owner who does not exist', async () => {
    const { tom } = await tomAndMia();
    for (const id of ['99999', 'abc']) {
      const res = await submitForm(tom, '/', `/owners/${id}/connect`, {});
      expect(res.status).toBe(404);
      expect(res.text).toContain('Owner not found');
    }
    expect(await prisma.connectionRequest.count()).toBe(0);
  });

  it('refuses a request without a CSRF token', async () => {
    const { tom, miaId } = await tomAndMia();
    const res = await tom.post(`/owners/${miaId}/connect`).type('form').send({});
    expect(res.status).toBe(403);
    expect(await prisma.connectionRequest.count()).toBe(0);
  });

  it('the database allows only one pending request per sender and recipient', async () => {
    const { tomId, miaId } = await tomAndMia();
    await prisma.connectionRequest.create({ data: { requesterId: tomId, recipientId: miaId } });
    await expect(
      prisma.connectionRequest.create({ data: { requesterId: tomId, recipientId: miaId } }),
    ).rejects.toThrow();
  });

  it('two simultaneous duplicate requests create one request', async () => {
    const { tom, miaId } = await tomAndMia();
    const results = await Promise.all([
      requestConnection(tom, miaId),
      requestConnection(tom, miaId),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([303, 400]);
    expect(await prisma.connectionRequest.count()).toBe(1);
  });
});

describe('connection storage', () => {
  it('stores one row per pair, whichever owner comes first', async () => {
    const { tomId, miaId } = await tomAndMia();
    await connect(prisma, miaId, tomId);
    await expect(connect(prisma, tomId, miaId)).rejects.toThrow();
    expect(await prisma.connection.count()).toBe(1);
    expect(await areConnected(prisma, tomId, miaId)).toBe(true);
    expect(await areConnected(prisma, miaId, tomId)).toBe(true);
  });
});
