import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { areConnected } from '../../src/connections/connections.js';
import { createPrismaClient } from '../../src/db.js';
import {
  MIA,
  answerRequest,
  disconnect,
  idOf,
  pendingRequest,
  requestConnection,
  signedInAgain,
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

const signOut = (agent: Awaited<ReturnType<typeof signedInOwner>>) =>
  submitForm(agent, '/', '/sign-out', {});

describe('My connections and requests pages', () => {
  it('lists connections with profile links and disconnect buttons, and is in the menu', async () => {
    const tom = await signedInOwner(app, TOM);
    const mia = await signedInOwner(app, MIA);
    const tomId = await idOf(prisma, TOM);
    const miaId = await idOf(prisma, MIA);
    expect((await tom.get('/connections')).text).toContain('You have no connections yet.');

    await requestConnection(tom, miaId);
    await answerRequest(mia, (await pendingRequest(prisma, tomId, miaId))?.id ?? 0, 'approve');

    const page = await tom.get('/connections');
    expect(page.status).toBe(200);
    expect(page.text).toContain(`href="/owners/${miaId}">Mia</a>`);
    expect(page.text).toContain(`action="/owners/${miaId}/disconnect"`);
    expect(page.text).toMatch(/href="\/connections" aria-current="page">.*Connections<\/a>/);
  });

  it('lists sent requests with cancel buttons on the requests page', async () => {
    const tom = await signedInOwner(app, TOM);
    await signedInOwner(app, MIA);
    const tomId = await idOf(prisma, TOM);
    const miaId = await idOf(prisma, MIA);
    expect((await tom.get('/connections/requests')).text).toContain(
      'You have not sent any requests that are still waiting.',
    );
    await requestConnection(tom, miaId);
    const req = await pendingRequest(prisma, tomId, miaId);
    const page = await tom.get('/connections/requests');
    expect(page.text).toContain('Sent requests');
    expect(page.text).toContain(`href="/owners/${miaId}">Mia</a>`);
    expect(page.text).toContain(`action="/connections/requests/${req?.id}/cancel"`);
  });

  it('only shows your own connections', async () => {
    const tom = await signedInOwner(app, TOM);
    const mia = await signedInOwner(app, MIA);
    const zoe = await signedInOwner(app, ZOE);
    const tomId = await idOf(prisma, TOM);
    const miaId = await idOf(prisma, MIA);
    await requestConnection(tom, miaId);
    await answerRequest(mia, (await pendingRequest(prisma, tomId, miaId))?.id ?? 0, 'approve');
    const page = await zoe.get('/connections');
    expect(page.text).toContain('You have no connections yet.');
    expect(page.text).not.toContain('Mia');
  });
});

describe('A1: request, pending, approve, persist across sign-out, disconnect', () => {
  it('runs end to end', async () => {
    const tom = await signedInOwner(app, TOM);
    const mia = await signedInOwner(app, MIA);
    const tomId = await idOf(prisma, TOM);
    const miaId = await idOf(prisma, MIA);

    // Send a request; no connection exists while it is pending.
    await requestConnection(tom, miaId);
    expect(await areConnected(prisma, tomId, miaId)).toBe(false);
    expect((await tom.get('/connections')).text).toContain('You have no connections yet.');
    expect((await mia.get('/connections')).text).toContain('You have no connections yet.');

    // The request persists across sign-out and back in, for both owners.
    await signOut(tom);
    await signOut(mia);
    const tom2 = await signedInAgain(app, TOM);
    const mia2 = await signedInAgain(app, MIA);
    expect((await tom2.get('/connections/requests')).text).toContain(
      `href="/owners/${miaId}">Mia</a>`,
    );
    expect((await mia2.get('/connections/requests')).text).toContain(
      `href="/owners/${tomId}">Tom</a>`,
    );

    // The recipient approves; both see the mutual connection after signing out and back in.
    await answerRequest(mia2, (await pendingRequest(prisma, tomId, miaId))?.id ?? 0, 'approve');
    await signOut(tom2);
    await signOut(mia2);
    const tom3 = await signedInAgain(app, TOM);
    const mia3 = await signedInAgain(app, MIA);
    expect((await tom3.get('/connections')).text).toContain(`href="/owners/${miaId}">Mia</a>`);
    expect((await mia3.get('/connections')).text).toContain(`href="/owners/${tomId}">Tom</a>`);
    expect((await tom3.get(`/owners/${miaId}`)).text).toContain('You are connected with Mia.');

    // Either owner disconnects; neither remains connected, also after signing in again.
    await disconnect(tom3, miaId);
    await signOut(mia3);
    const mia4 = await signedInAgain(app, MIA);
    expect((await mia4.get('/connections')).text).toContain('You have no connections yet.');
    expect((await tom3.get('/connections')).text).toContain('You have no connections yet.');
    expect(await areConnected(prisma, tomId, miaId)).toBe(false);
  });
});

describe('A6: a denied request leaves neither owner connected, after signing in again', () => {
  it('runs end to end', async () => {
    const tom = await signedInOwner(app, TOM);
    const mia = await signedInOwner(app, MIA);
    const tomId = await idOf(prisma, TOM);
    const miaId = await idOf(prisma, MIA);

    await requestConnection(tom, miaId);
    await answerRequest(mia, (await pendingRequest(prisma, tomId, miaId))?.id ?? 0, 'deny');
    expect(await areConnected(prisma, tomId, miaId)).toBe(false);

    await signOut(tom);
    await signOut(mia);
    const tom2 = await signedInAgain(app, TOM);
    const mia2 = await signedInAgain(app, MIA);
    for (const [agent, otherId] of [
      [tom2, miaId],
      [mia2, tomId],
    ] as const) {
      expect((await agent.get('/connections')).text).toContain('You have no connections yet.');
      const profile = await agent.get(`/owners/${otherId}`);
      expect(profile.text).not.toContain('You are connected with');
      expect(profile.text).toContain('Request connection');
    }
    expect((await mia2.get('/connections/requests')).text).toContain(
      'You have no connection requests waiting.',
    );
    expect(await prisma.connection.count()).toBe(0);
  });
});
