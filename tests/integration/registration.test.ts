import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { createPrismaClient } from '../../src/db.js';
import { submitForm } from '../helpers/http.js';
import { resetDatabase } from '../helpers/reset-db.js';

const prisma = createPrismaClient();
const app = createApp({ prisma });

beforeEach(() => resetDatabase(prisma));
afterAll(() => prisma.$disconnect());

function register(data: Record<string, string>) {
  return submitForm(request.agent(app), '/register', '/register', data);
}

const form = { email: 'tom@example.com', password: 'Whiskers9', displayName: 'Tom' };

describe('A7: registration', () => {
  it('shows the sign-up form', async () => {
    const res = await request(app).get('/register');
    expect(res.status).toBe(200);
    for (const field of ['email', 'password', 'displayName']) {
      expect(res.text).toContain(`name="${field}"`);
    }
  });

  it('creates an account with a hashed password', async () => {
    const res = await register(form);
    expect(res.status).toBe(201);
    expect(res.text).toContain('Your account has been created');

    const users = await prisma.user.findMany();
    expect(users).toHaveLength(1);
    expect(users[0]).toMatchObject({ email: 'tom@example.com', displayName: 'Tom' });
    expect(users[0]?.passwordHash).toMatch(/^\$argon2id\$/);
    expect(users[0]?.passwordHash).not.toContain('Whiskers9');
  });

  it('rejects a duplicate email, ignoring case, and creates nothing', async () => {
    await register(form);
    const res = await register({ ...form, email: 'TOM@example.com', displayName: 'Other Tom' });
    expect(res.status).toBe(400);
    expect(res.text).toContain('An account with this email already exists.');
    expect(await prisma.user.count()).toBe(1);
  });

  it('reports a duplicate email together with other field errors', async () => {
    await register(form);
    const res = await register({ ...form, password: 'whiskers' });
    expect(res.status).toBe(400);
    expect(res.text).toContain('An account with this email already exists.');
    expect(res.text).toContain('Password must include at least one number.');
    expect(await prisma.user.count()).toBe(1);
  });

  it.each([
    ['invalid email', { ...form, email: 'not-an-email' }, 'Enter a valid email address.'],
    ['missing display name', { ...form, displayName: '' }, 'Enter a display name.'],
    [
      'password with no number',
      { ...form, password: 'Whiskers' },
      'Password must include at least one number.',
    ],
    [
      'password with no uppercase',
      { ...form, password: 'whiskers9' },
      'Password must include at least one uppercase letter.',
    ],
    ['short password', { ...form, password: 'Whisk9' }, 'Password must be at least 8 characters.'],
  ])('rejects %s with an explanation and creates nothing', async (_label, body, message) => {
    const res = await register(body);
    expect(res.status).toBe(400);
    expect(res.text).toContain(message);
    expect(await prisma.user.count()).toBe(0);
  });

  it('keeps entered email and display name but never echoes the password', async () => {
    const res = await register({ ...form, password: 'weakpass' });
    expect(res.status).toBe(400);
    expect(res.text).toContain('value="tom@example.com"');
    expect(res.text).toContain('value="Tom"');
    expect(res.text).not.toContain('weakpass');
  });

  it('refuses a sign-up without a valid CSRF token', async () => {
    const res = await request(app).post('/register').type('form').send(form);
    expect(res.status).toBe(403);
    expect(await prisma.user.count()).toBe(0);
  });

  it('escapes user input in the re-rendered form', async () => {
    const res = await register({
      ...form,
      password: 'x',
      displayName: '<script>alert(1)</script>',
    });
    expect(res.text).not.toContain('<script>alert(1)</script>');
    expect(res.text).toContain('&lt;script&gt;');
  });
});
