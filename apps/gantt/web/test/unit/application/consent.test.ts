// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The consent window's use cases: what it shows for a client's request, Allow and Cancel sending the browser back to
 * the client, which failures are the page's to report, and who is asked to sign in first.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allowClient, cancelClient, openConsent, type ConsentChoice } from '../../../src/application/consent.ts';
import { RequestRefusedError } from '../../../src/application/ports.ts';
import type { PageSession } from '../../../src/application/session.ts';
import { makeEmail, reporter } from '../../fixtures.ts';
import { fakeConsent, makeConsentAsk, makeWorkspaces } from '../../connecting.ts';
import { fakeSession, makeSignedInPerson } from '../../signingIn.ts';

const REQUEST = '?response_type=code&client_id=client-1&state=state-1';
/** Lumen Works chosen, to read only. */
const READ: ConsentChoice = { workspaces: [{ id: 'lumen-1', rights: 'read' }] };

const BACK = 'https://agent.acme.example/cb?code=code-1&state=state-1';

/** What opening the window is given by somebody signed in: the server's answer and where failures go. */
function opening(asked: Parameters<typeof fakeConsent>[0], seen = reporter()): Parameters<typeof openConsent>[0] {
  const session = fakeSession({ person: makeSignedInPerson(), ways: ['google', 'name'], names: [] });
  return { server: fakeConsent(asked), reporter: seen, session, askToSignIn: () => undefined };
}

/** What the window opened by nobody signed in, or by `session`, came to: the client shown, whom it asked to sign in to end where, what was reported. */
async function openedOn(session: PageSession | Error, request = REQUEST): Promise<unknown[]> {
  const [asked, seen]: [unknown[], ReturnType<typeof reporter>] = [[], reporter()];
  const askToSignIn = (offered: PageSession, page: string): void => {
    asked.push([offered, page]);
  };
  const ports = { ...opening(makeConsentAsk(), seen), session: fakeSession(session), askToSignIn };
  const opened = await openConsent(ports, request);
  return [opened === null ? null : opened.client?.name, asked, seen.reports];
}

/** The window's own address with the same request, where a sign-in from it ends. */
const PAGE = '/connect?response_type=code&client_id=client-1&state=state-1';

void test('a person not signed in is asked to, by every way the copy offers, to end on the window with the request whole', async () => {
  const local = { person: null, ways: ['google', 'name'], names: ['Omar'] };
  const internet = { person: null, ways: ['google'], names: [] };
  assert.deepEqual(
    [await openedOn(local), await openedOn(internet)],
    [
      [null, [[local, PAGE]], []],
      [null, [[internet, PAGE]], []],
    ],
  );
});

/** A request whose sign-in would end on a page of this many characters. */
function requestOf(length: number): string {
  return `?state=${'a'.repeat(length - '/connect?state='.length)}`;
}

void test('a request as long as a page kept through a sign-in offers the account; one longer offers the name alone', async () => {
  const signedOut = { person: null, ways: ['google', 'name'], names: ['Omar'] };
  const [kept, over] = [await openedOn(signedOut, requestOf(2048)), await openedOn(signedOut, requestOf(2049))];
  assert.deepEqual(
    [kept, over],
    [
      [null, [[signedOut, `/connect${requestOf(2048)}`]], []],
      [null, [[{ person: null, ways: ['name'], names: ['Omar'] }, `/connect${requestOf(2049)}`]], []],
    ],
  );
});

void test('a request too long to come back to, on a copy with an account alone, says to sign in first', async () => {
  const [asked, refused] = [[] as string[], new RequestRefusedError('Sign in first')];
  const session = fakeSession({ person: null, ways: ['google'], names: [] });
  const askToSignIn = (_offered: PageSession, page: string): void => {
    asked.push(page);
  };
  const opened = await openConsent({ ...opening(refused), session, askToSignIn }, requestOf(2049));
  assert.deepEqual([opened?.state, opened?.why, asked], ['failed', 'Sign in first', []]);
});

void test('a copy without sign-in and a person entered are shown the request at once', async () => {
  const shown = [
    await openedOn({ person: null, ways: ['name'], names: ['Omar'] }),
    await openedOn({ person: makeSignedInPerson(), ways: ['google', 'name'], names: [] }),
  ];
  assert.deepEqual(shown, [
    ['Acme Agent (agent.acme.example)', [], []],
    ['Acme Agent (agent.acme.example)', [], []],
  ]);
});

void test('a refusal on opening is shown, never followed, even when it names where the client waits', async () => {
  const went: string[] = [];
  const back = 'https://agent.acme.example/cb?error=invalid_request&state=state-1';
  const ports = {
    ...opening(new RequestRefusedError('A PKCE challenge is required', back)),
    go: (url: string) => went.push(url),
  };
  const opened = await openConsent(ports, REQUEST);
  assert.deepEqual([opened?.state, opened?.why, went], ['failed', 'A PKCE challenge is required', []]);
});

void test('#386 AC1: a name in no workspace is told to make one first, not asked for its name again', async () => {
  const waiting = { name: 'Ola', email: null, canAdd: true };
  const session = fakeSession({ person: null, ways: ['google', 'name'], names: ['Ola'], waiting });
  const asked: string[] = [];
  const askToSignIn = (_offered: PageSession, page: string): void => {
    asked.push(page);
  };
  const opened = await openConsent({ ...opening(makeConsentAsk()), session, askToSignIn }, REQUEST);
  const why = 'You are in no workspace yet. Open Vikha and make one, then connect this app again.';
  assert.deepEqual([opened?.state, opened?.why, asked], ['failed', why, []]);
});

void test('#386: an account in none that may make no workspace is still asked to sign in, by another account', async () => {
  const waiting = { name: 'Omar', email: makeEmail('omar'), canAdd: false };
  const session = { person: null, ways: ['google'], names: [], waiting };
  assert.deepEqual(await openedOn(session), [null, [[session, PAGE]], []]);
});

void test('a session that cannot be read is reported, and the server is still asked about the request', async () => {
  const report = ['HTTP 502', { action: 'read the session' }];
  assert.deepEqual(await openedOn(new Error('HTTP 502')), ['Acme Agent (agent.acme.example)', [], [report]]);
});

void test('the window says who is signed in: with no address when they entered by name, nobody without sign-in', async () => {
  const named = makeConsentAsk({ person: { name: 'Ola', email: null } });
  const [byName, nobody] = [
    await openConsent(opening(named), REQUEST),
    await openConsent(opening(makeConsentAsk({ person: null })), REQUEST),
  ];
  assert.deepEqual([byName?.person, nobody?.person], [{ name: 'Ola', email: null }, null]);
});

void test('AC6: a sound request opens with the client by the name it gave, the workspaces and the one open on the page', async () => {
  const seen = reporter();
  assert.deepEqual(await openConsent(opening(makeConsentAsk(), seen), REQUEST), {
    client: { kind: 'other', name: 'Acme Agent (agent.acme.example)' },
    person: { name: 'Dana', email: 'dana@acme.example' },
    workspaces: makeWorkspaces(),
    workspace: 'lumen-1',
    way: 'google',
  });
  assert.deepEqual(seen.reports, []);
});

void test("a refused request opens as failed with the server's reason, which is no fault of the page", async () => {
  const seen = reporter();
  const refused = new RequestRefusedError('This client may not ask here');
  assert.deepEqual(await openConsent(opening(refused, seen), REQUEST), {
    client: null,
    workspaces: [],
    state: 'failed',
    why: 'This client may not ask here',
    way: null,
  });
  assert.deepEqual(seen.reports, []);
});

void test('a server that cannot be reached opens as failed and is reported', async () => {
  const seen = reporter();
  const opened = await openConsent(opening(new Error('HTTP 502'), seen), REQUEST);
  assert.deepEqual([opened?.state, opened?.why], ['failed', 'HTTP 502']);
  assert.deepEqual(seen.reports, [['HTTP 502', { action: 'open the consent window' }]]);
});

void test('AC6: Allow sends the workspaces and the rights chosen and then the browser back to the client with its code', async () => {
  const server = fakeConsent(makeConsentAsk());
  const went: string[] = [];
  await allowClient({ server, reporter: reporter(), go: (url) => went.push(url) }, REQUEST, READ);
  assert.deepEqual([server.answers, went], [[{ answer: 'allow', ...READ }], [BACK]]);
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
