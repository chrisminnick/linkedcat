import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { createPrismaClient } from '../../src/db.js';
import { submitForm } from '../helpers/http.js';
import { registerOwnerViaForm, TOM } from '../helpers/owners.js';
import { resetDatabase } from '../helpers/reset-db.js';

const prisma = createPrismaClient();
const app = createApp({ prisma, inviteCode: 'purr-2027' });

beforeEach(() => resetDatabase(prisma));
afterAll(() => prisma.$disconnect());

const register = (data: Record<string, string>) =>
  submitForm(request.agent(app), '/register', '/register', { ...TOM, ...data });

const DUPLICATE = 'An account with this email already exists.';

describe('signing up with an invite code', () => {
  it('shows the field only when a code is set', async () => {
    expect((await request(app).get('/register')).text).toContain('name="inviteCode"');
    const open = createApp({ prisma, inviteCode: null });
    expect((await request(open).get('/register')).text).not.toContain('name="inviteCode"');
  });

  it('creates an account with the right code', async () => {
    expect((await register({ inviteCode: 'purr-2027' })).status).toBe(201);
    expect(await prisma.user.count()).toBe(1);
  });

  it('ignores spaces around the code', async () => {
    expect((await register({ inviteCode: ' purr-2027 ' })).status).toBe(201);
  });

  it.each([
    ['a missing code', {}, 'Enter the invite code you were given.'],
    ['a blank code', { inviteCode: '  ' }, 'Enter the invite code you were given.'],
    [
      'a wrong code',
      { inviteCode: 'purr-2026' },
      'That invite code is not right. Check it and try again.',
    ],
    [
      'a code in the wrong case',
      { inviteCode: 'PURR-2027' },
      'That invite code is not right. Check it and try again.',
    ],
  ])('explains %s and creates nothing', async (_label, data, message) => {
    const res = await register(data as Record<string, string>);
    expect(res.status).toBe(400);
    expect(res.text).toContain(message);
    expect(res.text).toContain('value="tom@example.com"');
    expect(await prisma.user.count()).toBe(0);
  });

  it('does not reveal existing emails without the code', async () => {
    await registerOwnerViaForm(createApp({ prisma, inviteCode: null }), TOM);
    const without = await register({ inviteCode: 'wrong' });
    expect(without.status).toBe(400);
    expect(without.text).not.toContain(DUPLICATE);
    expect((await register({ inviteCode: 'purr-2027' })).text).toContain(DUPLICATE);
  });

  it('keeps the code when another field is wrong', async () => {
    const res = await register({ inviteCode: 'purr-2027', password: 'weak' });
    expect(res.status).toBe(400);
    expect(res.text).toContain('value="purr-2027"');
    expect(res.text).not.toContain('That invite code is not right.');
  });
});
