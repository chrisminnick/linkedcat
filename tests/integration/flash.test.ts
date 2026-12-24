import type { AddressInfo } from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';
import { afterAll, beforeEach, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { createPrismaClient } from '../../src/db.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import { signedInOwner } from '../helpers/connections.js';
import { csrfToken } from '../helpers/http.js';
import { TOM } from '../helpers/owners.js';
import { resetDatabase } from '../helpers/reset-db.js';

const prisma = createPrismaClient();
beforeEach(() => resetDatabase(prisma));
afterAll(() => prisma.$disconnect());

// Browsers follow a redirect as soon as its headers arrive, so the message has to be stored by then.
it('stores the confirmation message before redirecting, even when the database is slow', async () => {
  const slow = prisma.$extends({
    query: {
      session: {
        async upsert({ args, query }) {
          await sleep(200);
          return query(args);
        },
      },
    },
  }) as unknown as PrismaClient;
  const agent = await signedInOwner(createApp({ prisma }), TOM);
  const token = await csrfToken(agent, '/');
  const { sid } = await prisma.session.findFirstOrThrow({
    where: { data: { contains: 'userId' } },
  });
  const cookie = agent.jar.getCookies({
    domain: '127.0.0.1',
    path: '/',
    secure: false,
    script: false,
  });

  const server = createApp({ prisma: slow }).listen(0);
  try {
    const { port } = server.address() as AddressInfo;
    const res = await fetch(`http://127.0.0.1:${port}/updates`, {
      method: 'POST',
      redirect: 'manual',
      headers: { cookie: cookie.toValueString() },
      body: new URLSearchParams({ _csrf: token, text: 'Biscuit found the sunny spot.' }),
    });
    expect(res.status).toBe(303);
    const row = await prisma.session.findUniqueOrThrow({ where: { sid } });
    expect(JSON.parse(row.data)).toHaveProperty('flash');
  } finally {
    server.close();
  }
});
