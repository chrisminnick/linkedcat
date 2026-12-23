import request from 'supertest';
import type { Express } from 'express';
import type TestAgent from 'supertest/lib/agent.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import { submitForm } from './http.js';
import { registerOwnerViaForm, signIn, type OwnerCredentials } from './owners.js';

export const MIA: OwnerCredentials = {
  email: 'mia@example.com',
  password: 'Mittens12',
  displayName: 'Mia',
};

export async function signedInOwner(app: Express, owner: OwnerCredentials): Promise<TestAgent> {
  const agent = await registerOwnerViaForm(app, owner);
  await signIn(agent, owner);
  return agent;
}

export async function signedInAgain(app: Express, owner: OwnerCredentials): Promise<TestAgent> {
  const agent = request.agent(app);
  await signIn(agent, owner);
  return agent;
}

export async function idOf(prisma: PrismaClient, owner: OwnerCredentials): Promise<number> {
  return (await prisma.user.findUniqueOrThrow({ where: { email: owner.email } })).id;
}

/** Posts a connection request from the recipient's profile page, as the button does. */
export function requestConnection(agent: TestAgent, recipientId: number) {
  return submitForm(agent, `/owners/${recipientId}`, `/owners/${recipientId}/connect`, {});
}
