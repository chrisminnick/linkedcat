import type { Response } from 'supertest';
import type TestAgent from 'supertest/lib/agent.js';

/** Loads a page and returns the CSRF token from its form. */
export async function csrfToken(agent: TestAgent, pagePath: string): Promise<string> {
  const res = await agent.get(pagePath);
  const match = /name="_csrf" value="([^"]+)"/.exec(res.text);
  if (!match?.[1]) throw new Error(`No CSRF token on ${pagePath} (status ${res.status})`);
  return match[1];
}

/** Submits a form the way a browser would: load the page, then post with its token. */
export async function submitForm(
  agent: TestAgent,
  pagePath: string,
  actionPath: string,
  data: Record<string, string>,
): Promise<Response> {
  const _csrf = await csrfToken(agent, pagePath);
  return agent
    .post(actionPath)
    .type('form')
    .send({ ...data, _csrf });
}
