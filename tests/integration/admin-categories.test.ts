import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createAdmin } from '../../src/accounts/admin.js';
import { createApp } from '../../src/app.js';
import { categoryTree, seedCategories } from '../../src/listings/categories.js';
import { createPrismaClient } from '../../src/db.js';
import { signedInOwner } from '../helpers/connections.js';
import { submitForm } from '../helpers/http.js';
import { signIn, TOM, type OwnerCredentials } from '../helpers/owners.js';
import { resetDatabase } from '../helpers/reset-db.js';

const prisma = createPrismaClient();
const app = createApp({ prisma });
const ADA: OwnerCredentials = {
  email: 'ada@example.com',
  password: 'Admin1234',
  displayName: 'Ada',
};

beforeEach(async () => {
  await resetDatabase(prisma);
  await seedCategories(prisma);
});
afterAll(() => prisma.$disconnect());

type Agent = Awaited<ReturnType<typeof signedInOwner>>;

async function admin(): Promise<Agent> {
  await createAdmin(prisma, ADA);
  const agent = request.agent(app);
  await signIn(agent, ADA);
  return agent;
}

const PAGE = '/admin/categories';
const add = (agent: Agent, name: string, parentId = '') =>
  submitForm(agent, PAGE, PAGE, { name, parentId });
const rename = (agent: Agent, id: number, name: string) =>
  submitForm(agent, PAGE, `${PAGE}/${id}/rename`, { name });
const remove = (agent: Agent, id: number) => submitForm(agent, PAGE, `${PAGE}/${id}/delete`, {});
const idOf = async (name: string) =>
  (await prisma.category.findFirstOrThrow({ where: { name } })).id;

describe('A22: admins manage categories', () => {
  it('shows the category tree with add, rename and delete controls', async () => {
    const ada = await admin();
    const page = await ada.get(PAGE);
    expect(page.status).toBe(200);
    expect(page.text).toMatch(/Pet products[\s\S]*Food &amp; treats/);
    expect(page.text).toContain(`action="${PAGE}/${await idOf('Grooming')}/rename"`);
    expect(page.text).toContain(`action="${PAGE}/${await idOf('Grooming')}/delete"`);
    expect((await ada.get('/admin/owners')).text).toContain(`href="${PAGE}">Categories</a>`);
  });

  it('adds a top-level category and a subcategory', async () => {
    const ada = await admin();
    const res = await add(ada, '  Pet events  ');
    expect(res.status).toBe(303);
    const events = await idOf('Pet events');
    await add(ada, 'Cat shows', String(events));
    const tree = await categoryTree(prisma);
    expect(tree.find((c) => c.name === 'Pet events')?.children.map((c) => c.name)).toEqual([
      'Cat shows',
    ]);
    expect((await ada.get(PAGE)).text).toContain('Added “Cat shows”.');
  });

  it('renames a category', async () => {
    const ada = await admin();
    const id = await idOf('Grooming');
    const res = await rename(ada, id, 'Grooming & bathing');
    expect(res.status).toBe(303);
    expect((await prisma.category.findUniqueOrThrow({ where: { id } })).name).toBe(
      'Grooming & bathing',
    );
  });

  it('deletes an empty category (N9)', async () => {
    const ada = await admin();
    const id = await idOf('Grooming');
    const res = await remove(ada, id);
    expect(res.status).toBe(303);
    expect(await prisma.category.count({ where: { id } })).toBe(0);
    expect((await ada.get(PAGE)).text).toContain('Deleted “Grooming”.');
  });

  it('refuses to delete a category that has subcategories (N9)', async () => {
    const ada = await admin();
    const id = await idOf('Pet services');
    const res = await remove(ada, id);
    expect(res.status).toBe(400);
    expect(res.text).toContain(
      '“Pet services” still has subcategories. Delete or move them before deleting it.',
    );
    expect(await prisma.category.count({ where: { id } })).toBe(1);
  });

  it.each([
    ['a blank name', '   ', '', 'Enter a category name.'],
    [
      'a name over 60 characters',
      'x'.repeat(61),
      '',
      'Category names must be 60 characters or fewer.',
    ],
    [
      'a duplicate top-level name, ignoring case',
      'pet SERVICES',
      '',
      'There is already a category named “pet SERVICES” here.',
    ],
  ])('refuses %s', async (_label, name, parent, message) => {
    const ada = await admin();
    const before = await prisma.category.count();
    const res = await add(ada, name, parent);
    expect(res.status).toBe(400);
    expect(res.text.replaceAll('&#34;', '"')).toContain(message);
    expect(await prisma.category.count()).toBe(before);
  });

  it('refuses a duplicate subcategory name under the same parent, but allows it elsewhere', async () => {
    const ada = await admin();
    const services = await idOf('Pet services');
    expect((await add(ada, 'grooming', String(services))).status).toBe(400);
    const products = await idOf('Pet products');
    expect((await add(ada, 'Grooming', String(products))).status).toBe(303);
  });

  it('keeps categories two levels deep', async () => {
    const ada = await admin();
    const grooming = await idOf('Grooming');
    const res = await add(ada, 'Nail trims', String(grooming));
    expect(res.status).toBe(400);
    expect(res.text).toContain('Subcategories can only be added to a top-level category.');
  });

  it('refuses renaming to a sibling name', async () => {
    const ada = await admin();
    const res = await rename(ada, await idOf('Grooming'), 'veterinary care');
    expect(res.status).toBe(400);
    expect(await prisma.category.count({ where: { name: 'Grooming' } })).toBe(1);
  });

  it('returns not found for unknown categories', async () => {
    const ada = await admin();
    expect((await rename(ada, 99999, 'X')).status).toBe(404);
    expect((await remove(ada, 99999)).status).toBe(404);
    expect((await add(ada, 'Orphan', '99999')).status).toBe(404);
  });
});

describe('A22 / D13: non-admins cannot manage categories', () => {
  it('gets forbidden on every category page and action, and nothing changes', async () => {
    const tom = await signedInOwner(app, TOM);
    const id = await idOf('Grooming');
    const before = await prisma.category.count();
    expect((await tom.get(PAGE)).status).toBe(403);
    expect((await submitForm(tom, '/', PAGE, { name: 'Hacked', parentId: '' })).status).toBe(403);
    expect((await submitForm(tom, '/', `${PAGE}/${id}/rename`, { name: 'Hacked' })).status).toBe(
      403,
    );
    expect((await submitForm(tom, '/', `${PAGE}/${id}/delete`, {})).status).toBe(403);
    expect(await prisma.category.count()).toBe(before);
    expect((await prisma.category.findUniqueOrThrow({ where: { id } })).name).toBe('Grooming');
  });
});
