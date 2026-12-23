import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../server.js';
import { openDb } from '../db.js';

let server;
let base;

before(async () => {
  server = createApp(openDb(':memory:')).listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://localhost:${server.address().port}/api`;
});

after(() => server.close());

function client() {
  let cookie = '';
  return async (path, { method = 'GET', body } = {}) => {
    const res = await fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json', cookie },
      body: body && JSON.stringify(body),
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    return { status: res.status, data: await res.json() };
  };
}

test('rejects unauthenticated requests', async () => {
  const api = client();
  assert.equal((await api('/feed')).status, 401);
});

test('logs in with seeded demo account and rejects bad passwords', async () => {
  const api = client();
  assert.equal((await api('/login', { method: 'POST', body: { email: 'maya@example.com', password: 'nope' } })).status, 401);
  const { status, data } = await api('/login', { method: 'POST', body: { email: 'maya@example.com', password: 'meow1234' } });
  assert.equal(status, 200);
  assert.equal(data.name, 'Maya Okafor');
  assert.equal(data.password_hash, undefined);
});

test('full flow: signup, cat, post, purr, comment, connect, endorse, gig, message', async () => {
  const alice = client();
  const bob = client();
  const a = (await alice('/signup', { method: 'POST', body: { name: 'Alice', email: 'alice@x.com', password: 'secret1' } })).data;
  const b = (await bob('/signup', { method: 'POST', body: { name: 'Bob', email: 'bob@x.com', password: 'secret1' } })).data;
  assert.equal((await bob('/signup', { method: 'POST', body: { name: 'B2', email: 'bob@x.com', password: 'secret1' } })).status, 409);

  const cat = (await alice('/cats', { method: 'POST', body: { name: 'Mittens', breed: 'Calico' } })).data;
  assert.equal((await alice(`/cats/${cat.id}/skills`, { method: 'POST', body: { name: 'Napping' } })).status, 201);

  const post = (await alice('/posts', { method: 'POST', body: { body: 'Hello cats', cat_id: cat.id } })).data;
  assert.equal(post.cat_name, 'Mittens');

  assert.deepEqual((await bob(`/posts/${post.id}/purr`, { method: 'POST' })).data, { purred: true, purrs: 1 });
  assert.deepEqual((await bob(`/posts/${post.id}/purr`, { method: 'POST' })).data, { purred: false, purrs: 0 });
  await bob(`/posts/${post.id}/comments`, { method: 'POST', body: { body: 'Cute!' } });
  const feed = (await bob('/feed')).data;
  assert.equal(feed.find((p) => p.id === post.id).comments[0].body, 'Cute!');

  // Bob can't delete Alice's post
  assert.equal((await bob(`/posts/${post.id}`, { method: 'DELETE' })).status, 404);

  assert.equal((await alice(`/connections/${b.id}`, { method: 'POST' })).data.connection, 'pending_sent');
  assert.equal((await bob('/network')).data.incoming[0].id, a.id);
  assert.equal((await bob(`/connections/${a.id}`, { method: 'POST' })).data.connection, 'connected');

  const profile = (await bob(`/users/${a.id}`)).data;
  assert.equal(profile.connection, 'connected');
  const skill = profile.cats[0].skills[0];
  assert.equal((await bob(`/skills/${skill.id}/endorse`, { method: 'POST' })).data.endorsed, true);
  assert.equal((await alice(`/skills/${skill.id}/endorse`, { method: 'POST' })).status, 400);
  assert.equal((await bob(`/users/${a.id}`)).data.cats[0].skills[0].endorsements, 1);

  const gig = (await alice('/gigs', { method: 'POST', body: { title: 'Sitter needed', kind: 'Cat Sitting' } })).data;
  await bob(`/gigs/${gig.id}/apply`, { method: 'POST', body: { note: 'Pick me' } });
  const aliceGig = (await alice('/gigs?kind=Cat%20Sitting')).data.gigs.find((g) => g.id === gig.id);
  assert.equal(aliceGig.applicants[0].note, 'Pick me');
  const bobGig = (await bob('/gigs')).data.gigs.find((g) => g.id === gig.id);
  assert.equal(bobGig.applied_by_me, true);
  assert.equal(bobGig.applicants, undefined);

  await bob(`/messages/${a.id}`, { method: 'POST', body: { body: 'Hi Alice' } });
  await alice(`/messages/${b.id}`, { method: 'POST', body: { body: 'Hi Bob' } });
  const convos = (await alice('/messages')).data;
  assert.equal(convos.length, 1);
  assert.equal(convos[0].last_body, 'Hi Bob');
  assert.equal((await bob(`/messages/${a.id}`)).data.messages.length, 2);

  const search = (await bob('/search?q=Mittens')).data;
  assert.equal(search.cats[0].owner_name, 'Alice');
});
