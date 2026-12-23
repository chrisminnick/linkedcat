import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';

describe('GET /health', () => {
  it('responds 200 with the running page', async () => {
    const res = await request(createApp({ prisma: {} as PrismaClient })).get('/health');
    expect(res.status).toBe(200);
    expect(res.text).toContain('LinkedCat is running');
  });
});
