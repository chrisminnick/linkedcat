import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { createPrismaClient } from '../../src/db.js';
import { MAX_CATS } from '../../src/profiles/profile.js';
import { submitForm } from '../helpers/http.js';
import { registerOwnerViaForm, signIn, TOM, type OwnerCredentials } from '../helpers/owners.js';
import { resetDatabase } from '../helpers/reset-db.js';

const prisma = createPrismaClient();
const app = createApp({ prisma });
const MIA: OwnerCredentials = {
  email: 'mia@example.com',
  password: 'Mittens12',
  displayName: 'Mia',
};

beforeEach(() => resetDatabase(prisma));
afterAll(() => prisma.$disconnect());

async function signedIn(owner: OwnerCredentials = TOM) {
  const agent = await registerOwnerViaForm(app, owner);
  await signIn(agent, owner);
  return agent;
}

const saveProfile = (agent: Awaited<ReturnType<typeof signedIn>>, data: Record<string, string>) =>
  submitForm(agent, '/profile/edit', '/profile/edit', data);
const addCat = (agent: Awaited<ReturnType<typeof signedIn>>, name: string) =>
  submitForm(agent, '/profile/edit', '/profile/cats', { name });

async function tom() {
  return prisma.user.findUniqueOrThrow({ where: { email: TOM.email }, include: { cats: true } });
}

describe('A10: owner profile', () => {
  it('shows the edit form with the current owner name and an empty location', async () => {
    const agent = await signedIn();
    const res = await agent.get('/profile/edit');
    expect(res.status).toBe(200);
    expect(res.text).toContain('value="Tom"');
    expect(res.text).toContain('<option value="CA">California</option>');
    expect(res.text).toContain('You have not added any cats yet.');
  });

  it('saves owner name, state and city', async () => {
    const agent = await signedIn();
    const res = await saveProfile(agent, { displayName: 'Tom Cat', state: 'TX', city: 'Austin' });
    expect(res.status).toBe(303);
    expect(res.headers.location).toBe('/profile/edit?saved=1');
    expect(await tom()).toMatchObject({ displayName: 'Tom Cat', state: 'TX', city: 'Austin' });
    const page = await agent.get(res.headers.location ?? '');
    expect(page.text).toContain('Your profile has been saved.');
    expect(page.text).toContain('<option value="TX" selected>Texas</option>');
    expect(page.text).toContain('value="Austin"');
  });

  it('adds several cats and removes one', async () => {
    const agent = await signedIn();
    for (const name of ['Whiskers', 'Mittens', 'Shadow']) {
      expect((await addCat(agent, name)).status).toBe(303);
    }
    const mittens = (await tom()).cats.find((c) => c.name === 'Mittens');
    const res = await submitForm(agent, '/profile/edit', `/profile/cats/${mittens?.id}/delete`, {});
    expect(res.status).toBe(303);
    const page = await agent.get('/profile/edit');
    expect(page.text).toMatch(/Whiskers[\s\S]*Shadow/);
    expect(page.text).not.toContain('Mittens');
    expect((await tom()).cats.map((c) => c.name)).toEqual(['Whiskers', 'Shadow']);
  });

  it('keeps profile and cats after signing out and back in', async () => {
    const agent = await signedIn();
    await saveProfile(agent, { displayName: 'Tom Cat', state: 'WA', city: 'Seattle' });
    await addCat(agent, 'Whiskers');
    await addCat(agent, 'Shadow');
    await submitForm(agent, '/profile/edit', '/sign-out', {});

    const again = request.agent(app);
    await signIn(again);
    const page = await again.get('/profile/edit');
    expect(page.text).toContain('value="Tom Cat"');
    expect(page.text).toContain('<option value="WA" selected>Washington</option>');
    expect(page.text).toContain('value="Seattle"');
    expect(page.text).toMatch(/Whiskers[\s\S]*Shadow/);
  });

  it('clears the location when state and city are both emptied (N3)', async () => {
    const agent = await signedIn();
    await saveProfile(agent, { displayName: 'Tom', state: 'TX', city: 'Austin' });
    await saveProfile(agent, { displayName: 'Tom', state: '', city: '' });
    expect(await tom()).toMatchObject({ state: null, city: null });
  });

  it.each([
    ['a blank owner name', { displayName: '', state: '', city: '' }, 'Enter your owner name.'],
    [
      'an unknown state',
      { displayName: 'Tom', state: 'ZZ', city: 'X' },
      'Choose a state from the list.',
    ],
    [
      'a city without a state',
      { displayName: 'Tom', state: '', city: 'Austin' },
      'Choose a state for your city.',
    ],
    [
      'a state without a city',
      { displayName: 'Tom', state: 'TX', city: '' },
      'Enter a city for your state.',
    ],
  ])('rejects %s with an explanation and saves nothing', async (_label, data, message) => {
    const agent = await signedIn();
    await saveProfile(agent, { displayName: 'Tom', state: 'CA', city: 'Fresno' });
    const res = await saveProfile(agent, data);
    expect(res.status).toBe(400);
    expect(res.text).toContain(message);
    expect(await tom()).toMatchObject({ displayName: 'Tom', state: 'CA', city: 'Fresno' });
  });

  it('the new owner name is used across the app', async () => {
    const agent = await signedIn();
    await saveProfile(agent, { displayName: 'Tom Cat', state: '', city: '' });
    expect((await agent.get('/')).text).toContain('Signed in as Tom Cat');
  });

  it.each([
    ['a blank name', '  ', "Enter your cat's name."],
    ['a name over 50 characters', 'x'.repeat(51), 'Cat name must be 50 characters or fewer.'],
  ])('rejects a cat with %s', async (_label, name, message) => {
    const agent = await signedIn();
    const res = await addCat(agent, name);
    expect(res.status).toBe(400);
    expect(res.text.replaceAll('&#39;', "'")).toContain(message);
    expect((await tom()).cats).toHaveLength(0);
  });

  it('rejects a duplicate cat name, ignoring case', async () => {
    const agent = await signedIn();
    await addCat(agent, 'Whiskers');
    const res = await addCat(agent, ' whiskers ');
    expect(res.status).toBe(400);
    expect(res.text).toContain('You already have a cat named whiskers.');
    expect((await tom()).cats).toHaveLength(1);
  });

  it(`allows at most ${MAX_CATS} cats`, async () => {
    const agent = await signedIn();
    const owner = await tom();
    await prisma.cat.createMany({
      data: Array.from({ length: MAX_CATS }, (_, i) => ({ ownerId: owner.id, name: `Cat ${i}` })),
    });
    const res = await addCat(agent, 'One too many');
    expect(res.status).toBe(400);
    expect(res.text).toContain(`You can list up to ${MAX_CATS} cats.`);
    expect((await tom()).cats).toHaveLength(MAX_CATS);
  });

  it("cannot remove another owner's cat (D13)", async () => {
    const miaAgent = await signedIn(MIA);
    await addCat(miaAgent, 'Luna');
    const luna = await prisma.cat.findFirstOrThrow({ where: { name: 'Luna' } });
    const tomAgent = await signedIn();
    const res = await submitForm(tomAgent, '/profile/edit', `/profile/cats/${luna.id}/delete`, {});
    expect(res.status).toBe(404);
    expect(await prisma.cat.count({ where: { id: luna.id } })).toBe(1);
  });

  it('profile changes need a CSRF token and a signed-in owner', async () => {
    const agent = await signedIn();
    const noToken = await agent
      .post('/profile/edit')
      .type('form')
      .send({ displayName: 'Hacked', state: '', city: '' });
    expect(noToken.status).toBe(403);
    expect((await tom()).displayName).toBe('Tom');
    const signedOut = await request(app).get('/profile/edit');
    expect(signedOut.status).toBe(303);
  });

  it('escapes owner and cat names', async () => {
    const agent = await signedIn();
    await addCat(agent, '<b>Bold</b>');
    const page = await agent.get('/profile/edit');
    expect(page.text).not.toContain('<b>Bold</b>');
    expect(page.text).toContain('&lt;b&gt;Bold&lt;/b&gt;');
  });
});
