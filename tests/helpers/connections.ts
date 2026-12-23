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

/** The pending request from one owner to another, if any. */
export function pendingRequest(prisma: PrismaClient, requesterId: number, recipientId: number) {
  return prisma.connectionRequest.findUnique({
    where: { requesterId_recipientId: { requesterId, recipientId } },
  });
}

/** Approves or denies a request from the recipient's requests page, as the buttons do. */
export function answerRequest(agent: TestAgent, requestId: number, answer: 'approve' | 'deny') {
  return submitForm(
    agent,
    '/connections/requests',
    `/connections/requests/${requestId}/${answer}`,
    {},
  );
}

export function cancelRequest(agent: TestAgent, requestId: number, fromPage: string) {
  return submitForm(agent, fromPage, `/connections/requests/${requestId}/cancel`, {});
}

export function disconnect(agent: TestAgent, otherId: number) {
  return submitForm(agent, `/owners/${otherId}`, `/owners/${otherId}/disconnect`, {});
}
