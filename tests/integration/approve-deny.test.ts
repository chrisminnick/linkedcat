import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { areConnected } from '../../src/connections/connections.js';
import { approveRequest } from '../../src/connections/connections.js';
import { createPrismaClient } from '../../src/db.js';
import {
  MIA,
  answerRequest,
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

/** Tom has sent Mia a request. */
async function tomAskedMia() {
  const tom = await signedInOwner(app, TOM);
  const mia = await signedInOwner(app, MIA);
  const tomId = await idOf(prisma, TOM);
  const miaId = await idOf(prisma, MIA);
  await requestConnection(tom, miaId);
  const req = await pendingRequest(prisma, tomId, miaId);
  if (!req) throw new Error('request not created');
  return { tom, mia, tomId, miaId, requestId: req.id };
}

describe('incoming requests page', () => {
  it('lists incoming requests with accept and decline buttons, and counts them', async () => {
    const { mia, tomId, requestId } = await tomAskedMia();
    const page = await mia.get('/connections/requests');
    expect(page.status).toBe(200);
    expect(page.text).toContain(`href="/owners/${tomId}">Tom</a>`);
    expect(page.text).toContain(`action="/connections/requests/${requestId}/approve"`);
    expect(page.text).toContain(`action="/connections/requests/${requestId}/deny"`);
    expect(page.text).toContain(
      'href="/connections/requests" aria-current="page">Requests (1)</a>',
    );
  });

  it('says so when there are no requests', async () => {
    const { tom } = await tomAskedMia();
    const page = await tom.get('/connections/requests');
    expect(page.text).toContain('You have no connection requests waiting.');
    expect(page.text).toContain('href="/connections/requests" aria-current="page">Requests</a>');
  });

  it("shows approve and deny on the requester's profile too", async () => {
    const { mia, tomId, requestId } = await tomAskedMia();
    const page = await mia.get(`/owners/${tomId}`);
    expect(page.text).toContain(`action="/connections/requests/${requestId}/approve"`);
    expect(page.text).toContain(`action="/connections/requests/${requestId}/deny"`);
  });
});

describe('A1 (approval step): approving creates one mutual connection', () => {
  it('connects both owners and removes the request', async () => {
    const { tom, mia, tomId, miaId, requestId } = await tomAskedMia();
    const res = await answerRequest(mia, requestId, 'approve');
    expect(res.status).toBe(303);
    expect(res.headers.location).toBe('/connections/requests');
    expect((await mia.get(res.headers.location ?? '')).text).toContain(
      'You are now connected with Tom.',
    );

    expect(await prisma.connection.count()).toBe(1);
    expect(await areConnected(prisma, tomId, miaId)).toBe(true);
    expect(await prisma.connectionRequest.count()).toBe(0);

    expect((await tom.get(`/owners/${miaId}`)).text).toContain('You are connected with Mia.');
    expect((await mia.get(`/owners/${tomId}`)).text).toContain('You are connected with Tom.');
  });

  it('returns to the profile when approved from there', async () => {
    const { mia, tomId, requestId } = await tomAskedMia();
    const res = await submitForm(
      mia,
      `/owners/${tomId}`,
      `/connections/requests/${requestId}/approve`,
      {
        returnTo: `/owners/${tomId}`,
      },
    );
    expect(res.headers.location).toBe(`/owners/${tomId}`);
  });

  it('ignores an off-site return address', async () => {
    const { mia, requestId } = await tomAskedMia();
    const res = await submitForm(
      mia,
      '/connections/requests',
      `/connections/requests/${requestId}/approve`,
      {
        returnTo: 'https://evil.example',
      },
    );
    expect(res.headers.location).toBe('/connections/requests');
  });
});

describe('A6 (denial step): denying creates no connection', () => {
  it('removes the request; the requester sees not connected and may ask again (D11)', async () => {
    const { tom, mia, tomId, miaId, requestId } = await tomAskedMia();
    const res = await answerRequest(mia, requestId, 'deny');
    expect(res.status).toBe(303);
    expect((await mia.get(res.headers.location ?? '')).text).toContain(
      'You declined the request from Tom.',
    );

    expect(await prisma.connection.count()).toBe(0);
    expect(await areConnected(prisma, tomId, miaId)).toBe(false);
    expect(await prisma.connectionRequest.count()).toBe(0);

    const tomView = await tom.get(`/owners/${miaId}`);
    expect(tomView.text).not.toContain('You are connected with Mia.');
    expect(tomView.text).not.toContain('Request sent, waiting');
    expect(tomView.text).not.toMatch(/denied|declined/i);
    expect(tomView.text).toContain(`action="/owners/${miaId}/connect"`);

    expect((await requestConnection(tom, miaId)).status).toBe(303);
    expect(await prisma.connectionRequest.count()).toBe(1);
  });
});

describe('only the recipient can answer a request (D13)', () => {
  it('the requester and other owners get not found, and nothing changes', async () => {
    const { tom, requestId } = await tomAskedMia();
    const zoe = await signedInOwner(app, ZOE);
    for (const agent of [tom, zoe]) {
      for (const answer of ['approve', 'deny'] as const) {
        const res = await answerRequest(agent, requestId, answer);
        expect(res.status).toBe(404);
        expect(res.text).toContain('This request is no longer waiting for you.');
      }
    }
    expect(await prisma.connectionRequest.count()).toBe(1);
    expect(await prisma.connection.count()).toBe(0);
  });

  it('answering twice or answering an unknown request is not found', async () => {
    const { mia, requestId } = await tomAskedMia();
    await answerRequest(mia, requestId, 'approve');
    expect((await answerRequest(mia, requestId, 'deny')).status).toBe(404);
    expect((await answerRequest(mia, 99999, 'approve')).status).toBe(404);
    expect(await prisma.connection.count()).toBe(1);
  });

  it('needs a CSRF token', async () => {
    const { mia, requestId } = await tomAskedMia();
    const res = await mia.post(`/connections/requests/${requestId}/approve`).type('form').send({});
    expect(res.status).toBe(403);
    expect(await prisma.connection.count()).toBe(0);
  });
});

describe('A15: crossing requests', () => {
  it('approving one revokes the other', async () => {
    const { tom, mia, tomId, miaId, requestId } = await tomAskedMia();
    await requestConnection(mia, tomId);
    expect(await prisma.connectionRequest.count()).toBe(2);

    await answerRequest(mia, requestId, 'approve');
    expect(await prisma.connection.count()).toBe(1);
    expect(await prisma.connectionRequest.count()).toBe(0);

    for (const [agent, otherId] of [
      [tom, miaId],
      [mia, tomId],
    ] as const) {
      const page = await agent.get(`/owners/${otherId}`);
      expect(page.text).toContain('You are connected with');
      expect(page.text).not.toContain('Request sent, waiting');
      expect(page.text).not.toContain('has asked to connect with you');
      expect((await agent.get('/connections/requests')).text).toContain(
        'You have no connection requests waiting.',
      );
    }
  });

  it('both owners approving at the same moment still makes one connection', async () => {
    const { tom, mia, tomId, requestId } = await tomAskedMia();
    await requestConnection(mia, tomId);
    const reverse = await pendingRequest(prisma, await idOf(prisma, MIA), tomId);
    const results = await Promise.all([
      answerRequest(mia, requestId, 'approve'),
      answerRequest(tom, reverse?.id ?? 0, 'approve'),
    ]);
    for (const r of results) expect([303, 404]).toContain(r.status);
    expect(await prisma.connection.count()).toBe(1);
    expect(await prisma.connectionRequest.count()).toBe(0);
  });

  it('survives many simultaneous crossing approvals', async () => {
    const [a, b] = await Promise.all(
      ['a', 'b'].map((n) =>
        prisma.user.create({
          data: { email: `${n}@example.com`, passwordHash: 'x', displayName: n },
        }),
      ),
    );
    if (!a || !b) throw new Error('owners were not created');
    for (let round = 0; round < 50; round++) {
      await prisma.connection.deleteMany();
      const toB = await prisma.connectionRequest.create({
        data: { requesterId: a.id, recipientId: b.id },
      });
      const toA = await prisma.connectionRequest.create({
        data: { requesterId: b.id, recipientId: a.id },
      });
      const results = await Promise.all([
        approveRequest(prisma, toB.id, b.id),
        approveRequest(prisma, toA.id, a.id),
      ]);
      expect(results.filter((r) => r.ok)).toHaveLength(1);
      expect(await prisma.connection.count()).toBe(1);
      expect(await prisma.connectionRequest.count()).toBe(0);
    }
  }, 30_000);
});
