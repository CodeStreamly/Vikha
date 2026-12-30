// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The consent window left for a sign-in to one more workspace and opened again: the way in it offers, the choice taken
 * up, and a client that is not registered any more.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  allowClient,
  ChoiceChangedError,
  ClientGoneError,
  openConsent,
  withChoice,
  type ConsentOpened,
} from '../../../src/application/consent.ts';
import { RequestRefusedError } from '../../../src/application/ports.ts';
import type { PageSession } from '../../../src/application/session.ts';
import { fakeAway, fakeConsent, makeAway, makeConsentAsk, makePlace, makeWorkspaces } from '../../connecting.ts';
import { makeEmail, reporter } from '../../fixtures.ts';
import { fakeSession, makeSignedInPerson } from '../../signingIn.ts';

const REQUEST = '?response_type=code&client_id=client-1&state=state-1';
/** The window's own address with the same request, where a sign-in from it ends. */
const PAGE = `/connect${REQUEST}`;
const GONE = 'This client is not registered with the copy';

/** The way in the window offers somebody signed in; `over` changes their session. */
async function wayOffered(over: Partial<PageSession>, request = REQUEST): Promise<string | null | undefined> {
  const session = fakeSession({ person: makeSignedInPerson(), ways: ['google', 'name'], names: [], ...over });
  const server = fakeConsent(makeConsentAsk());
  const opened = await openConsent({ server, reporter: reporter(), session, askToSignIn: () => undefined }, request);
  return opened?.way;
}

/** A request whose page, once marked, is of this many characters. */
function requestOf(length: number): string {
  return `?state=${'a'.repeat(length - '/connect?state='.length - '&came=1'.length)}`;
}

void test('AC1: the window offers the account’s way in, none where it is by name alone or at a workspace’s own address', async () => {
  const offered = [
    await wayOffered({}),
    await wayOffered({ ways: ['name'] }),
    await wayOffered({ copyAddress: 'https://vikha.local' }),
  ];
  assert.deepEqual(offered, ['google', null, null]);
});

void test('AC1: a request too long to come back to with the mark of a sign-in offers none, for it would be lost', async () => {
  assert.deepEqual([await wayOffered({}, requestOf(2048)), await wayOffered({}, requestOf(2049))], ['google', null]);
});

/** The window as opened for Dana, Acme open and Lumen Works just signed in to; `over` changes some of it. */
function makeOpened(over: Partial<ConsentOpened> = {}): ConsentOpened {
  const { person } = makeConsentAsk();
  const client = { kind: 'other' as const, name: 'Acme Agent' };
  return { client, person, workspaces: makeWorkspaces(), workspace: 'acme-1', way: 'google', ...over };
}

/** The choice left in the window; `over` changes some of it. */
function makeLeft(over: Parameters<typeof makeAway>[0] = {}): ReturnType<typeof makeAway> {
  return makeAway({ page: PAGE, client: null, ...over });
}

void test('AC1: everything chosen is there on the way back, with the workspace signed in to', () => {
  const opened = withChoice(makeOpened(), fakeAway(makeLeft()), { page: PAGE, hasSignedIn: true, stranger: null });
  assert.deepEqual(
    [opened.chosen?.map(({ id, rights }) => [id, rights]), opened.back],
    [[['acme-1', 'read']], { id: 'lumen-1', ok: true }],
  );
});

void test('AC1: an account that is not in the workspace is named; nobody signed in names none', () => {
  const workspaces = [makePlace()];
  const [made, none] = [true, false].map(
    (hasSignedIn) =>
      withChoice(makeOpened({ workspaces }), fakeAway(makeLeft()), { page: PAGE, hasSignedIn, stranger: null }).back,
  );
  const email = makeEmail('dana');
  assert.deepEqual(
    [made, none],
    [
      { id: 'lumen-1', ok: false, email, why: 'not-a-member' },
      { id: 'lumen-1', ok: false },
    ],
  );
});

void test('AC1: a window opened by whoever is in by a name, or by nobody, names no account', () => {
  const at = { page: PAGE, hasSignedIn: true, stranger: null };
  const backs = [{ name: 'Omar', email: null }, null].map(
    (person) => withChoice(makeOpened({ workspaces: [makePlace()], person }), fakeAway(makeLeft()), at).back,
  );
  const unnamed = { id: 'lumen-1', ok: false, email: null, why: 'not-a-member' };
  assert.deepEqual(backs, [unnamed, unnamed]);
});

void test('AC1: an account in no team, let in nowhere, is told so by its own address, not that of who is in the window', () => {
  const at = { page: PAGE, hasSignedIn: false, stranger: makeEmail('ola') };
  const { back } = withChoice(makeOpened({ workspaces: [makePlace()] }), fakeAway(makeLeft()), at);
  assert.deepEqual(back, { id: 'lumen-1', ok: false, email: makeEmail('ola'), why: 'not-a-member' });
});

void test('AC1: a sign-in that added the workspace it opened says so, one led back here by its own end', () => {
  const rows = [makePlace(), makePlace({ id: 'b' }), makePlace({ id: 'c' })];
  const at = { page: PAGE, hasSignedIn: true, stranger: null };
  const opened = withChoice(makeOpened({ workspaces: rows, workspace: 'c' }), fakeAway(makeLeft({ asked: null })), at);
  const came = { hasSignedIn: true, email: makeEmail('ola'), workspace: null };
  const led = withChoice(makeOpened({ workspaces: [makePlace()], person: null }), fakeAway(makeLeft({ came })), {
    page: PAGE,
    ...{ hasSignedIn: false, stranger: null },
  });
  assert.deepEqual([opened.back?.id, led.back?.email], ['c', makeEmail('ola')]);
});

void test('AC1: a choice of another request, or of Settings, is let go; a window that cannot ask leaves it waiting', () => {
  const at = { page: PAGE, hasSignedIn: true, stranger: null };
  const others = [makeLeft({ page: '/connect?state=other' }), makeAway({ page: PAGE }), null];
  const opened = makeOpened();
  assert.deepEqual(
    others.map((away) => withChoice(opened, fakeAway(away), at)),
    [opened, opened, opened],
  );
  const [store, failed] = [fakeAway(makeLeft()), makeOpened({ state: 'failed' })];
  assert.deepEqual([withChoice(failed, store, at), store.kept()], [failed, makeLeft()]);
});

void test('a client that is not registered any more opens as a request that stands for nothing, which is no fault of the page', async () => {
  const seen = reporter();
  const session = fakeSession({ person: makeSignedInPerson(), ways: ['google'], names: [] });
  const ports = { server: fakeConsent(new ClientGoneError(GONE)), reporter: seen, session };
  const opened = await openConsent({ ...ports, askToSignIn: () => undefined }, REQUEST);
  assert.deepEqual([opened?.state, opened?.why, seen.reports], ['gone', GONE, []]);
});

/** What an Allow refused so comes to when the request is asked about again and answered so. */
async function refusedAs(refusal: Error, again: Parameters<typeof fakeConsent>[0]): Promise<unknown> {
  const ports = { server: fakeConsent(again, refusal), reporter: reporter(), go: () => undefined };
  const choice = { workspaces: [{ id: 'acme-1', rights: 'read' as const }] };
  return allowClient(ports, REQUEST, choice).catch((error: unknown) => error);
}

void test('an Allow refused because the client is gone says so; refused for another reason it says that one', async () => {
  const [refusal, gone] = [new RequestRefusedError('Not taken'), new ClientGoneError(GONE)];
  const said = await refusedAs(refusal, gone);
  assert.ok(said instanceof ClientGoneError);
  assert.deepEqual([said.name, said.message], ['ClientGoneError', 'Not taken']);
  const answered = new RequestRefusedError('Not taken', 'https://agent.acme.example/cb');
  const changed = new ChoiceChangedError('The workspaces changed', []);
  const failure = new Error('HTTP 500');
  assert.deepEqual(
    [
      await refusedAs(refusal, makeConsentAsk()),
      await refusedAs(refusal, new Error('HTTP 502')),
      (await refusedAs(answered, gone)) === answered,
      (await refusedAs(changed, gone)) === changed,
      (await refusedAs(failure, gone)) === failure,
    ],
    [refusal, refusal, true, true, true],
  );
});
