import { execFileSync } from 'node:child_process';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createAdmin } from '../../src/accounts/admin.js';
import { ROLE_ADMIN, ROLE_OWNER } from '../../src/accounts/roles.js';
import { createApp } from '../../src/app.js';
import { createPrismaClient } from '../../src/db.js';
import { submitForm } from '../helpers/http.js';
import { registerOwnerViaForm, signIn, TOM, type OwnerCredentials } from '../helpers/owners.js';
import { resetDatabase } from '../helpers/reset-db.js';

const prisma = createPrismaClient();
const app = createApp({ prisma });

const ADA: OwnerCredentials = {
  email: 'ada@example.com',
  password: 'Admin1234',
  displayName: 'Ada',
};

beforeEach(() => resetDatabase(prisma));
afterAll(() => prisma.$disconnect());

async function adminAgent() {
  const result = await createAdmin(prisma, ADA);
  expect(result.ok).toBe(true);
  const agent = request.agent(app);
  await signIn(agent, ADA);
  return agent;
}

async function ownerAgent(owner: OwnerCredentials = TOM) {
  const agent = await registerOwnerViaForm(app, owner);
  await signIn(agent, owner);
  return agent;
}

describe('A9: admin bootstrap', () => {
  it('new sign-ups are ordinary owners', async () => {
    await registerOwnerViaForm(app);
    expect((await prisma.user.findUniqueOrThrow({ where: { email: TOM.email } })).role).toBe(
      ROLE_OWNER,
    );
  });

  it('createAdmin creates an admin account with a hashed password', async () => {
    const result = await createAdmin(prisma, ADA);
    expect(result).toMatchObject({ ok: true, outcome: 'created' });
    const user = await prisma.user.findUniqueOrThrow({ where: { email: ADA.email } });
    expect(user.role).toBe(ROLE_ADMIN);
    expect(user.passwordHash).toMatch(/^\$argon2id\$/);
  });

  it('createAdmin applies the sign-up rules', async () => {
    const result = await createAdmin(prisma, { ...ADA, password: 'weak' });
    expect(result.ok).toBe(false);
    expect(await prisma.user.count()).toBe(0);
  });

  it('createAdmin promotes an existing account without changing its password', async () => {
    await registerOwnerViaForm(app);
    const before = await prisma.user.findUniqueOrThrow({ where: { email: TOM.email } });
    const result = await createAdmin(prisma, {
      email: 'TOM@example.com',
      password: '',
      displayName: '',
    });
    expect(result).toMatchObject({ ok: true, outcome: 'promoted' });
    const after = await prisma.user.findUniqueOrThrow({ where: { email: TOM.email } });
    expect(after.role).toBe(ROLE_ADMIN);
    expect(after.passwordHash).toBe(before.passwordHash);
  });

  it('createAdmin reports an account that is already an admin', async () => {
    await createAdmin(prisma, ADA);
    const result = await createAdmin(prisma, ADA);
    expect(result).toMatchObject({ ok: true, outcome: 'already-admin' });
    expect(await prisma.user.count()).toBe(1);
  });

  it('the admin:create command creates an admin that can sign in', async () => {
    const out = execFileSync(
      'npx',
      ['tsx', 'scripts/admin-create.ts', '--email', ADA.email, '--name', ADA.displayName],
      { env: { ...process.env, ADMIN_PASSWORD: ADA.password }, encoding: 'utf8' },
    );
    expect(out).toContain(`Created admin ${ADA.email}`);
    expect(out).toContain('Using the database at localhost.');
    const agent = request.agent(app);
    await signIn(agent, ADA);
    expect((await agent.get('/admin/owners')).status).toBe(200);
  });

  it('the admin:create command exits non-zero with explanations on bad input', () => {
    let error: { status?: number; stderr?: string } = {};
    try {
      execFileSync('npx', ['tsx', 'scripts/admin-create.ts', '--email', 'bad', '--name', 'X'], {
        env: { ...process.env, ADMIN_PASSWORD: 'weak' },
        encoding: 'utf8',
        stdio: 'pipe',
      });
    } catch (err) {
      error = err as typeof error;
    }
    expect(error.status).toBe(1);
    expect(error.stderr).toContain('Enter a valid email address.');
    expect(error.stderr).toContain('Password must be at least 8 characters.');
  });
});

describe('A9: admins promote owners', () => {
  it('an admin sees the owners list and promotes an owner', async () => {
    await registerOwnerViaForm(app);
    const tom = await prisma.user.findUniqueOrThrow({ where: { email: TOM.email } });
    const admin = await adminAgent();

    const list = await admin.get('/admin/owners');
    expect(list.status).toBe(200);
    expect(list.text).toContain('Tom');
    expect(list.text).toContain(`action="/admin/owners/${tom.id}/promote"`);

    const res = await submitForm(admin, '/admin/owners', `/admin/owners/${tom.id}/promote`, {});
    expect(res.status).toBe(303);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: tom.id } })).role).toBe(ROLE_ADMIN);

    const after = await admin.get(res.headers.location ?? '');
    expect(after.text).toContain('Tom is now an admin.');
  });

  it('a promoted owner can use admin pages', async () => {
    const tomAgent = await ownerAgent();
    expect((await tomAgent.get('/admin/owners')).status).toBe(403);
    const tom = await prisma.user.findUniqueOrThrow({ where: { email: TOM.email } });
    const admin = await adminAgent();
    await submitForm(admin, '/admin/owners', `/admin/owners/${tom.id}/promote`, {});
    expect((await tomAgent.get('/admin/owners')).status).toBe(200);
  });

  it('promoting an unknown owner returns not found', async () => {
    const admin = await adminAgent();
    const res = await submitForm(admin, '/admin/owners', '/admin/owners/99999/promote', {});
    expect(res.status).toBe(404);
  });

  it('promotion requires a CSRF token', async () => {
    await registerOwnerViaForm(app);
    const tom = await prisma.user.findUniqueOrThrow({ where: { email: TOM.email } });
    const admin = await adminAgent();
    const res = await admin.post(`/admin/owners/${tom.id}/promote`).type('form').send({});
    expect(res.status).toBe(403);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: tom.id } })).role).toBe(ROLE_OWNER);
  });

  it('only admins see the Admin link', async () => {
    const owner = await ownerAgent();
    expect((await owner.get('/')).text).not.toContain('href="/admin/owners"');
    const admin = await adminAgent();
    expect((await admin.get('/')).text).toContain('href="/admin/owners"');
  });
});

describe('A9 / D13: non-admins cannot use admin pages or actions', () => {
  it('a non-admin gets forbidden on the owners page and on promote, and nothing changes', async () => {
    const mia: OwnerCredentials = {
      email: 'mia@example.com',
      password: 'Mittens12',
      displayName: 'Mia',
    };
    await registerOwnerViaForm(app, mia);
    const miaRow = await prisma.user.findUniqueOrThrow({ where: { email: mia.email } });
    const tomAgent = await ownerAgent();

    const page = await tomAgent.get('/admin/owners');
    expect(page.status).toBe(403);
    expect(page.text).toContain('Only admins can do that.');

    const self = await prisma.user.findUniqueOrThrow({ where: { email: TOM.email } });
    for (const id of [miaRow.id, self.id]) {
      const res = await submitForm(tomAgent, '/', `/admin/owners/${id}/promote`, {});
      expect(res.status).toBe(403);
    }
    const roles = (await prisma.user.findMany()).map((u) => u.role);
    expect(roles).toEqual([ROLE_OWNER, ROLE_OWNER]);
  });

  it('signed-out visitors are sent to sign-in from admin pages', async () => {
    const res = await request(app).get('/admin/owners');
    expect(res.status).toBe(303);
    expect(res.headers.location).toBe('/sign-in?next=%2Fadmin%2Fowners');
  });
});
