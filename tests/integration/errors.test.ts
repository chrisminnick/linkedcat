import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { createPrismaClient } from '../../src/db.js';
import { csrfToken } from '../helpers/http.js';
import { signedInOwner } from '../helpers/connections.js';
import { TOM } from '../helpers/owners.js';
import { resetDatabase } from '../helpers/reset-db.js';

const prisma = createPrismaClient();
const app = createApp({ prisma });
afterAll(() => prisma.$disconnect());

describe('error pages', () => {
  it('explains a form that is too large to send, without a stack trace', async () => {
    await resetDatabase(prisma);
    const tom = await signedInOwner(app, TOM);
    const token = await csrfToken(tom, '/');
    const res = await tom
      .post('/updates')
      .type('form')
      .send(`_csrf=${token}&text=${'a'.repeat(70 * 1024)}`);
    expect(res.status).toBe(413);
    expect(res.text).toContain('That was too much to send at once.');
    expect(res.text).not.toMatch(/at .*\.(js|ts):\d+/);
    expect(await prisma.update.count()).toBe(0);
  });
});
