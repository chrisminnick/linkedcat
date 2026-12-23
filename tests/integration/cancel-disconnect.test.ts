import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { areConnected } from '../../src/connections/connections.js';
import { createPrismaClient } from '../../src/db.js';
import {
  MIA,
  answerRequest,
  cancelRequest,
  disconnect,
  idOf,
  pendingRequest,
  requestConnection,
  signedInOwner,
} from '../helpers/connections.js';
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

async function owners() {
  const tom = await signedInOwner(app, TOM);
  const mia = await signedInOwner(app, MIA);
  return { tom, mia, tomId: await idOf(prisma, TOM), miaId: await idOf(prisma, MIA) };
}

async function connected() {
  const o = await owners();
  await requestConnection(o.tom, o.miaId);
  const req = await pendingRequest(prisma, o.tomId, o.miaId);
  await answerRequest(o.mia, req?.id ?? 0, 'approve');
  expect(await areConnected(prisma, o.tomId, o.miaId)).toBe(true);
  return o;
}

describe('A16: cancelling a pending request', () => {
  it('the requester sees a Cancel button while the request is pending', async () => {
    const { tom, tomId, miaId } = await owners();
    await requestConnection(tom, miaId);
    const req = await pendingRequest(prisma, tomId, miaId);
    const page = await tom.get(`/owners/${miaId}`);
    expect(page.text).toContain(`action="/connections/requests/${req?.id}/cancel"`);
    expect(page.text).toContain('Cancel request');
  });

  it('cancelling removes the request for both owners and creates no connection', async () => {
    const { tom, mia, tomId, miaId } = await owners();
    await requestConnection(tom, miaId);
    const req = await pendingRequest(prisma, tomId, miaId);
    const res = await cancelRequest(tom, req?.id ?? 0, `/owners/${miaId}`);
    expect(res.status).toBe(303);
    expect(res.headers.location).toBe(`/owners/${miaId}`);
    expect((await tom.get(res.headers.location ?? '')).text).toContain(
      'You cancelled your connection request to Mia.',
    );

    expect(await prisma.connectionRequest.count()).toBe(0);
    expect(await prisma.connection.count()).toBe(0);
    const miaRequests = await mia.get('/connections/requests');
    expect(miaRequests.text).toContain('You have no connection requests waiting.');
    expect((await mia.get(`/owners/${tomId}`)).text).not.toContain('has asked to connect');
  });

  it('only the requester can cancel; others get not found and nothing changes (D13)', async () => {
    const { tom, mia, tomId, miaId } = await owners();
    const zoe = await signedInOwner(app, ZOE);
    await requestConnection(tom, miaId);
    const req = await pendingRequest(prisma, tomId, miaId);
    for (const agent of [mia, zoe]) {
      const res = await cancelRequest(agent, req?.id ?? 0, '/connections/requests');
      expect(res.status).toBe(404);
    }
    expect(await prisma.connectionRequest.count()).toBe(1);
  });

  it('cancelling an answered or unknown request is not found', async () => {
    const { tom, mia, tomId, miaId } = await owners();
    await requestConnection(tom, miaId);
    const req = await pendingRequest(prisma, tomId, miaId);
    await answerRequest(mia, req?.id ?? 0, 'deny');
    expect((await cancelRequest(tom, req?.id ?? 0, `/owners/${miaId}`)).status).toBe(404);
    expect((await cancelRequest(tom, 99999, `/owners/${miaId}`)).status).toBe(404);
  });
});

describe('A1 (disconnect step): either owner can disconnect', () => {
  it.each(['requester', 'recipient'] as const)(
    'the %s disconnects; neither remains connected',
    async (who) => {
      const { tom, mia, tomId, miaId } = await connected();
      const [agent, otherId, otherName] =
        who === 'requester' ? [tom, miaId, 'Mia'] : [mia, tomId, 'Tom'];

      const page = await agent.get(`/owners/${otherId}`);
      expect(page.text).toContain(`action="/owners/${otherId}/disconnect"`);

      const res = await disconnect(agent, otherId);
      expect(res.status).toBe(303);
      expect(res.headers.location).toBe(`/owners/${otherId}`);
      expect((await agent.get(res.headers.location ?? '')).text).toContain(
        `You are no longer connected with ${otherName}.`,
      );

      expect(await prisma.connection.count()).toBe(0);
      expect(await areConnected(prisma, tomId, miaId)).toBe(false);
      for (const [a, id] of [
        [tom, miaId],
        [mia, tomId],
      ] as const) {
        const view = await a.get(`/owners/${id}`);
        expect(view.text).not.toContain('You are connected with');
        expect(view.text).toContain(`action="/owners/${id}/connect"`);
      }
    },
  );

  it('disconnecting when not connected is explained and changes nothing (D13)', async () => {
    const { tom, miaId } = await owners();
    const res = await disconnect(tom, miaId);
    expect(res.status).toBe(400);
    expect(res.text).toContain('You are not connected with Mia.');
  });

  it('disconnecting an unknown owner is not found', async () => {
    const { tom } = await owners();
    expect((await disconnect(tom, 99999)).status).toBe(404);
  });

  it('needs a CSRF token', async () => {
    const { tom, miaId } = await connected();
    const res = await tom.post(`/owners/${miaId}/disconnect`).type('form').send({});
    expect(res.status).toBe(403);
    expect(await prisma.connection.count()).toBe(1);
  });

  it('another owner cannot break up a connection between two others', async () => {
    const { tomId, miaId } = await connected();
    const zoe = await signedInOwner(app, ZOE);
    for (const id of [tomId, miaId]) {
      const res = await disconnect(zoe, id);
      expect(res.status).toBe(400);
    }
    expect(await prisma.connection.count()).toBe(1);
  });
});

describe('A16: asking again after a cancel, a denial or a disconnect (D11)', () => {
  it('after a cancel', async () => {
    const { tom, tomId, miaId } = await owners();
    await requestConnection(tom, miaId);
    await cancelRequest(
      tom,
      (await pendingRequest(prisma, tomId, miaId))?.id ?? 0,
      `/owners/${miaId}`,
    );
    expect((await requestConnection(tom, miaId)).status).toBe(303);
    expect(await prisma.connectionRequest.count()).toBe(1);
  });

  it('after a denial', async () => {
    const { tom, mia, tomId, miaId } = await owners();
    await requestConnection(tom, miaId);
    await answerRequest(mia, (await pendingRequest(prisma, tomId, miaId))?.id ?? 0, 'deny');
    const view = await tom.get(`/owners/${miaId}`);
    expect(view.text).toContain('Request connection');
    expect(view.text).not.toMatch(/denied|declined/i);
    expect((await requestConnection(tom, miaId)).status).toBe(303);
    expect(await prisma.connectionRequest.count()).toBe(1);
  });

  it('after a disconnect, from either side', async () => {
    const { tom, mia, tomId, miaId } = await connected();
    await disconnect(mia, tomId);
    expect((await requestConnection(mia, tomId)).status).toBe(303);
    expect(await pendingRequest(prisma, miaId, tomId)).not.toBeNull();
    expect(await areConnected(prisma, tomId, miaId)).toBe(false);
    expect(tom).toBeDefined();
  });
});
