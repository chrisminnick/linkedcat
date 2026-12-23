import request from 'supertest';
import type { Express } from 'express';
import type TestAgent from 'supertest/lib/agent.js';
import { submitForm } from './http.js';

export interface OwnerCredentials {
  email: string;
  password: string;
  displayName: string;
}

export const TOM: OwnerCredentials = {
  email: 'tom@example.com',
  password: 'Whiskers9',
  displayName: 'Tom',
};

/** Registers an owner and returns a fresh, signed-out agent. */
export async function registerOwnerViaForm(app: Express, owner: OwnerCredentials = TOM) {
  const agent = request.agent(app);
  const res = await submitForm(agent, '/register', '/register', { ...owner });
  if (res.status !== 201) throw new Error(`Registration failed: ${res.status}`);
  return request.agent(app);
}

export async function signIn(agent: TestAgent, owner: OwnerCredentials = TOM) {
  return submitForm(agent, '/sign-in', '/sign-in', {
    email: owner.email,
    password: owner.password,
  });
}
