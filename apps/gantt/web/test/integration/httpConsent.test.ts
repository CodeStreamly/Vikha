// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The consent window's server over HTTP: what it asks about a client's request, the answer it posts, and the server's
 * refusals told apart from its failures.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ChoiceChangedError, ClientGoneError } from '../../src/application/consent.ts';
import { RequestRefusedError } from '../../src/application/ports.ts';
import { httpConsent } from '../../src/infrastructure/httpConsent.ts';
import { makeConsentAsk, makePlace, makeWorkspaces } from '../connecting.ts';
import { fakeServer } from '../fixtures.ts';
import { makeSignedInPerson } from '../signingIn.ts';

const REQUEST = '?response_type=code&client_id=client-1&state=state-1';
/** Acme chosen, to read and to propose. */
const CHOSEN = [{ id: 'acme-1', rights: 'propose' as const }];
const BACK = 'https://agent.acme.example/cb?code=code-1&state=state-1';

/** The server's answer about the Acme Agent: these places, and the workspaces of an older window, which are not read. */
function makeAnswer(places: unknown = makeWorkspaces()): object {
  const { person, workspace } = makeConsentAsk();
  return { client: { name: 'Acme Agent', host: 'agent.acme.example' }, person, workspace, workspaces: [], places };
}

void test('ask is GET /mcp/consent with the request as its query, answering the client, the places and the one open', async () => {
  const s = fakeServer(200, makeAnswer());
  assert.deepEqual(await httpConsent(s.fetchFn).ask(REQUEST), makeConsentAsk());
  assert.deepEqual(s.calls, [`GET /mcp/consent${REQUEST}`]);
});

void test('who is signed in is read with their email, without one when they entered by name, and nobody as null', async () => {
  const people = [{ name: 'Ola', email: null }, { email: makeSignedInPerson().email }, null];
  const read = people.map(async (person) => {
    const s = fakeServer(200, { ...makeAnswer(), person });
    return (await httpConsent(s.fetchFn).ask(REQUEST)).person;
  });
  assert.deepEqual(await Promise.all(read), [{ name: 'Ola', email: null }, null, null]);
});

void test('an answer is POST /mcp/consent with the request and the choice, resolving to where the browser goes', async () => {
  const s = fakeServer(200, { redirect: BACK });
  const server = httpConsent(s.fetchFn);
  const went = [
    await server.answer(REQUEST, { answer: 'allow', workspaces: CHOSEN }),
    await server.answer(REQUEST, { answer: 'cancel' }),
  ];
  assert.deepEqual(went, [BACK, BACK]);
  assert.deepEqual(s.calls, [
    `POST /mcp/consent ${JSON.stringify({ request: REQUEST, answer: 'allow', workspaces: CHOSEN })}`,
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
    new ClientGoneError('This client is not registered with the copy'),
  );
  const unsound = fakeServer(400, { error: 'invalid_request', error_description: 'A PKCE challenge is required' });
  await assert.rejects(
    httpConsent(unsound.fetchFn).ask(REQUEST),
    new RequestRefusedError('A PKCE challenge is required'),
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
  const none = fakeServer(200, { ...makeAnswer([]), workspace: null });
  assert.equal((await httpConsent(none.fetchFn).ask(REQUEST)).workspace, null);
});

void test('a refused answer that names where the client waits carries that address back', async () => {
  const back = 'https://agent.acme.example/cb?error=invalid_request&state=state-1';
  const refused = fakeServer(400, { error: 'The request expired', redirect: back });
  await assert.rejects(httpConsent(refused.fetchFn).answer(REQUEST, { answer: 'allow', workspaces: CHOSEN }), {
    message: 'The request expired',
    back,
  });
});

void test('any other failure, or an answer the page cannot read, is a plain error with the status', async () => {
  const failures = [
    httpConsent(fakeServer(500, { error: 'Something went wrong', code: 'req-1' }).fetchFn).ask(REQUEST),
    httpConsent(fakeServer(400, 'not json').fetchFn).ask(REQUEST),
    httpConsent(fakeServer(200, makeAnswer([{ id: 'copy' }])).fetchFn).ask(REQUEST),
    httpConsent(fakeServer(200, { ...makeAnswer(), client: { name: 'Acme Agent' } }).fetchFn).ask(REQUEST),
    httpConsent(fakeServer(200, { client: {}, places: [] }).fetchFn).ask(REQUEST),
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
    [false, 'Error: HTTP 200'],
  ]);
});

void test('an answer whose body is not JSON is a plain error with the status, carrying why it could not be read', async () => {
  const unreadable = new SyntaxError('Unexpected token < in JSON');
  const server = httpConsent(async () => ({ ok: false, status: 400, json: () => Promise.reject(unreadable) }));
  await assert.rejects(server.ask(REQUEST), { message: 'HTTP 400', cause: unreadable });
});

void test('a place says what the client may do there now, that its sign-in ran out and that the role lets no client in', async () => {
  const known = [
    makePlace({ rights: 'read', expired: true, off: 'role', logo: '/logo.png' }),
    makePlace({ rights: 'propose' }),
  ];
  const { role: _role, ...roleless } = makePlace();
  const answer = makeAnswer([...known, { ...roleless, rights: 'all', expired: 'yes', off: 'other' }]);
  const { workspaces } = await httpConsent(fakeServer(200, answer).fetchFn).ask(REQUEST);
  assert.deepEqual(workspaces, [...known, roleless]);
});

void test('an Allow of workspaces that changed since is refused with them as they are, for the window to ask again', async () => {
  const places = [makePlace({ expired: true })];
  const changed = fakeServer(409, {
    error: 'The workspaces changed',
    kind: 'changed',
    workspaces: places,
    redirect: null,
  });
  const why = await httpConsent(changed.fetchFn)
    .answer(REQUEST, { answer: 'allow', workspaces: CHOSEN })
    .catch((error: unknown) => error);
  assert.ok(why instanceof ChoiceChangedError);
  assert.deepEqual([why.message, why.kind, why.workspaces], ['The workspaces changed', 'changed', places]);
  assert.equal(why.name, 'ChoiceChangedError');
  const failed = fakeServer(500, { error: 'The workspaces changed', workspaces: places });
  const other = httpConsent(failed.fetchFn).answer(REQUEST, { answer: 'allow', workspaces: CHOSEN });
  await assert.rejects(other, (error) => !(error instanceof ChoiceChangedError));
  const bare = httpConsent(fakeServer(409, { error: 'The workspaces changed' }).fetchFn).answer(REQUEST, {
    answer: 'cancel',
  });
  await assert.rejects(bare, new Error('HTTP 409'));
});
