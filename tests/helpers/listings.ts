import type TestAgent from 'supertest/lib/agent.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import { submitForm } from './http.js';

export async function categoryId(prisma: PrismaClient, name: string): Promise<number> {
  return (await prisma.category.findFirstOrThrow({ where: { name } })).id;
}

export function createListing(agent: TestAgent, data: Record<string, string>) {
  return submitForm(agent, '/listings/new', '/listings', data);
}
