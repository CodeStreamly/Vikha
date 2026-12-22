// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The consent window's use cases: what it shows for a client's request, Allow and Cancel sending the browser back to
 * the client, and which failures are the page's to report.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allowClient, cancelClient, openConsent } from '../../../src/application/consent.ts';
import { RequestRefusedError } from '../../../src/application/ports.ts';
import { reporter } from '../../fixtures.ts';
import { fakeConsent, makeConsentAsk, makeWorkspaces } from '../../connecting.ts';

const REQUEST = '?response_type=code&client_id=client-1&state=state-1';
/** Lumen Works chosen, to read only. */
const READ = { workspace: 'lumen-1', rights: 'read' } as const;

const BACK = 'https://agent.acme.example/cb?code=code-1&state=state-1';

/** What opening the window is given: the server's answer, where failures go and the copy's host. */
function opening(asked: Parameters<typeof fakeConsent>[0], seen = reporter()): Parameters<typeof openConsent>[0] {
  return { server: fakeConsent(asked), reporter: seen, place: 'vikha.local' };
}

void test('the window says who is signed in: by the copy’s host when they entered by name, nobody without sign-in', async () => {
  const named = makeConsentAsk({ person: { name: 'Ola', email: null } });
  const [byName, nobody] = [
    await openConsent(opening(named), REQUEST),
    await openConsent(opening(makeConsentAsk({ person: null })), REQUEST),
  ];
  assert.deepEqual([byName.person, nobody.person], [{ name: 'Ola', email: 'vikha.local' }, null]);
});

void test('AC6: a sound request opens with the client by the name it gave, the workspaces and the one open on the page', async () => {
  const seen = reporter();
  assert.deepEqual(await openConsent(opening(makeConsentAsk(), seen), REQUEST), {
    client: { kind: 'other', name: 'Acme Agent' },
    person: { name: 'Dana', email: 'dana@acme.example' },
    workspaces: makeWorkspaces(),
    workspace: 'lumen-1',
  });
  assert.deepEqual(seen.reports, []);
});

void test("a refused request opens as failed with the server's reason, which is no fault of the page", async () => {
  const seen = reporter();
  const refused = new RequestRefusedError('This client is not registered with the copy');
  assert.deepEqual(await openConsent(opening(refused, seen), REQUEST), {
    client: null,
    workspaces: [],
    state: 'failed',
    why: 'This client is not registered with the copy',
  });
  assert.deepEqual(seen.reports, []);
});

void test('a server that cannot be reached opens as failed and is reported', async () => {
  const seen = reporter();
  const opened = await openConsent(opening(new Error('HTTP 502'), seen), REQUEST);
  assert.deepEqual([opened.state, opened.why], ['failed', 'HTTP 502']);
  assert.deepEqual(seen.reports, [['HTTP 502', { action: 'open the consent window' }]]);
});

void test('AC6: Allow sends the workspace and the rights chosen and then the browser back to the client with its code', async () => {
  const server = fakeConsent(makeConsentAsk());
  const went: string[] = [];
  await allowClient({ server, reporter: reporter(), go: (url) => went.push(url) }, REQUEST, {
    workspace: 'acme-1',
    rights: 'propose',
  });
  assert.deepEqual([server.answers, went], [[{ answer: 'allow', workspace: 'acme-1', rights: 'propose' }], [BACK]]);
});

void test('a refused Allow rejects with the reason for the window to say, sends nobody anywhere, reports nothing', async () => {
  const seen = reporter();
  const server = fakeConsent(makeConsentAsk(), new RequestRefusedError('The request was already answered'));
  const went: string[] = [];
  const allowed = allowClient({ server, reporter: seen, go: (url) => went.push(url) }, REQUEST, READ);
  await assert.rejects(allowed, /The request was already answered/u);
  assert.deepEqual([went, seen.reports], [[], []]);
});

void test('a refused Allow that names where the client waits sends the browser back there, still saying why', async () => {
  const back = 'https://agent.acme.example/cb?error=invalid_request&state=state-1';
  const seen = reporter();
  const server = fakeConsent(makeConsentAsk(), new RequestRefusedError('The request expired', back));
  const went: string[] = [];
  const allowed = allowClient({ server, reporter: seen, go: (url) => went.push(url) }, REQUEST, READ);
  await assert.rejects(allowed, /The request expired/u);
  assert.deepEqual([went, seen.reports], [[back], []]);
});

void test('a refused Cancel that names where the client waits sends the browser back there', async () => {
  const back = 'https://agent.acme.example/cb?error=access_denied&state=state-1';
  const server = fakeConsent(makeConsentAsk(), new RequestRefusedError('The request expired', back));
  const went: string[] = [];
  await cancelClient({ server, reporter: reporter(), go: (url) => went.push(url) }, REQUEST);
  assert.deepEqual(went, [back]);
});

void test('an Allow the server cannot take rejects and is reported', async () => {
  const seen = reporter();
  const server = fakeConsent(makeConsentAsk(), new Error('HTTP 500'));
  await assert.rejects(allowClient({ server, reporter: seen, go: () => undefined }, REQUEST, READ), /HTTP 500/u);
  assert.deepEqual(seen.reports, [['HTTP 500', { action: 'allow a client' }]]);
});

void test('Cancel sends the browser back to the client, which hears access_denied', async () => {
  const server = fakeConsent(makeConsentAsk(), 'https://agent.acme.example/cb?error=access_denied&state=state-1');
  const went: string[] = [];
  await cancelClient({ server, reporter: reporter(), go: (url) => went.push(url) }, REQUEST);
  assert.deepEqual(
    [server.answers, went],
    [[{ answer: 'cancel' }], ['https://agent.acme.example/cb?error=access_denied&state=state-1']],
  );
});

void test('a Cancel the server cannot take is reported, the window already saying not connected', async () => {
  const seen = reporter();
  const went: string[] = [];
  const server = fakeConsent(makeConsentAsk(), new Error('HTTP 500'));
  await cancelClient({ server, reporter: seen, go: (url) => went.push(url) }, REQUEST);
  assert.deepEqual([went, seen.reports], [[], [['HTTP 500', { action: 'cancel a client' }]]]);
});

void test('a Cancel of a request the server no longer takes is not reported: the client is not connected either way', async () => {
  const seen = reporter();
  const server = fakeConsent(makeConsentAsk(), new RequestRefusedError('The request was already answered'));
  await cancelClient({ server, reporter: seen, go: () => undefined }, REQUEST);
  assert.deepEqual([server.answers, seen.reports], [[{ answer: 'cancel' }], []]);
});
