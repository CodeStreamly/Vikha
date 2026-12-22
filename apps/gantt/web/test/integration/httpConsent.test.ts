// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The consent window's server over HTTP: what it asks about a client's request, the answer it posts, and the server's
 * refusals told apart from its failures.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RequestRefusedError } from '../../src/application/ports.ts';
import { httpConsent } from '../../src/infrastructure/httpConsent.ts';
import { makeConsentAsk } from '../connecting.ts';
import { fakeServer } from '../fixtures.ts';
import { makeSignedInPerson } from '../signingIn.ts';

const REQUEST = '?response_type=code&client_id=client-1&state=state-1';
const BACK = 'https://agent.acme.example/cb?code=code-1&state=state-1';

void test('ask is GET /mcp/consent with the request as its query, answering the client, the workspaces and the one open', async () => {
  const s = fakeServer(200, { ...makeConsentAsk(), client: { name: 'Acme Agent' } });
  assert.deepEqual(await httpConsent(s.fetchFn).ask(REQUEST), makeConsentAsk());
  assert.deepEqual(s.calls, [`GET /mcp/consent${REQUEST}`]);
});

void test('who is signed in is read with their email, without one when they entered by name, and nobody as null', async () => {
  const people = [{ name: 'Ola', email: null }, { email: makeSignedInPerson().email }, null];
  const read = people.map(async (person) => {
    const s = fakeServer(200, { ...makeConsentAsk(), client: { name: 'Acme Agent' }, person });
    return (await httpConsent(s.fetchFn).ask(REQUEST)).person;
  });
  assert.deepEqual(await Promise.all(read), [{ name: 'Ola', email: null }, null, null]);
});

void test('an answer is POST /mcp/consent with the request and the choice, resolving to where the browser goes', async () => {
  const s = fakeServer(200, { redirect: BACK });
  const server = httpConsent(s.fetchFn);
  const went = [
    await server.answer(REQUEST, { answer: 'allow', workspace: 'acme-1', rights: 'propose' }),
    await server.answer(REQUEST, { answer: 'cancel' }),
  ];
  assert.deepEqual(went, [BACK, BACK]);
  assert.deepEqual(s.calls, [
    `POST /mcp/consent ${JSON.stringify({ request: REQUEST, answer: 'allow', workspace: 'acme-1', rights: 'propose' })}`,
    `POST /mcp/consent ${JSON.stringify({ request: REQUEST, answer: 'cancel' })}`,
  ]);
});

void test('a refused request is a RequestRefusedError with the reason the server gives the person', async () => {
  const unknown = fakeServer(401, {
    error: 'invalid_client',
    error_description: 'This client is not registered with the copy',
  });
  await assert.rejects(
    httpConsent(unknown.fetchFn).ask(REQUEST),
    new RequestRefusedError('This client is not registered with the copy'),
  );
  const used = fakeServer(400, { error: 'The request was already answered', redirect: null });
  await assert.rejects(
    httpConsent(used.fetchFn).answer(REQUEST, { answer: 'cancel' }),
    new RequestRefusedError('The request was already answered'),
  );
});

void test('AC6: a person not in the workspace is refused with the reason, none open is none chosen first', async () => {
  const stranger = fakeServer(403, { error: 'You are not in this workspace' });
  const refused = httpConsent(stranger.fetchFn).ask(REQUEST);
  await assert.rejects(refused, new RequestRefusedError('You are not in this workspace'));
  const none = fakeServer(200, { client: { name: 'Acme Agent' }, workspaces: [], workspace: null });
  assert.equal((await httpConsent(none.fetchFn).ask(REQUEST)).workspace, null);
});

void test('a refused answer that names where the client waits carries that address back', async () => {
  const back = 'https://agent.acme.example/cb?error=invalid_request&state=state-1';
  const refused = fakeServer(400, { error: 'The request expired', redirect: back });
  await assert.rejects(
    httpConsent(refused.fetchFn).answer(REQUEST, { answer: 'allow', workspace: 'acme-1', rights: 'read' }),
    {
      message: 'The request expired',
      back,
    },
  );
});

void test('any other failure, or an answer the page cannot read, is a plain error with the status', async () => {
  const failures = [
    httpConsent(fakeServer(500, { error: 'Something went wrong', code: 'req-1' }).fetchFn).ask(REQUEST),
    httpConsent(fakeServer(400, 'not json').fetchFn).ask(REQUEST),
    httpConsent(fakeServer(200, { client: { name: 'Acme Agent' }, workspaces: [{ id: 'copy' }] }).fetchFn).ask(REQUEST),
    httpConsent(fakeServer(200, { client: {}, workspaces: [] }).fetchFn).ask(REQUEST),
    httpConsent(fakeServer(200, { redirect: null }).fetchFn).answer(REQUEST, { answer: 'cancel' }),
  ];
  const reasons = await Promise.all(
    failures.map((failure) =>
      failure.then(String, (error: unknown) => [error instanceof RequestRefusedError, String(error)]),
    ),
  );
  assert.deepEqual(reasons, [
    [false, 'Error: HTTP 500'],
    [false, 'Error: HTTP 400'],
    [false, 'Error: HTTP 200'],
    [false, 'Error: HTTP 200'],
    [false, 'Error: HTTP 200'],
  ]);
});

void test('an answer whose body is not JSON is a plain error with the status, carrying why it could not be read', async () => {
  const unreadable = new SyntaxError('Unexpected token < in JSON');
  const server = httpConsent(async () => ({ ok: false, status: 400, json: () => Promise.reject(unreadable) }));
  await assert.rejects(server.ask(REQUEST), { message: 'HTTP 400', cause: unreadable });
});
