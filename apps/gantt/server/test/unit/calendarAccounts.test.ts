// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * An account let in to its calendars with the copy's own client (#427): what the browser is sent with, which calendars
 * are offered and with which right, each refusal, and a calendar read with the account's key.
 *
 * @remarks
 * Google is in memory (`test/ownSignIn.ts`); nothing is sent anywhere. The clock stands at 15 Jan 2027.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { CalendarsGiven } from '../../src/application/ports.ts';
import type { KeptClient } from '../../src/application/signInPorts.ts';
import { GoogleAccounts } from '../../src/infrastructure/calendar/accounts.ts';
import type { HttpAnswer, HttpRequest } from '../../src/infrastructure/http.ts';
import { makeEmail } from '../factories.ts';
import { answer, answersInTurn } from '../http.ts';
import { makeCopyClient, makeReturns, MemoryProvider, stopTheClock } from '../ownSignIn.ts';
import { makeAnswer, makeProof } from '../signingIn.ts';

stopTheClock();

/** The two scopes of the calendars. */
const [LIST, EVENTS] = [
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
  'https://www.googleapis.com/auth/calendar.events',
];

/** What Google answers a token with when everything was allowed. */
const ALLOWED = { scope: `openid ${LIST} ${EVENTS}`, refresh_token: 'key-1' };

/** The account's calendars as Google lists them: one of each role, and a deleted one. */
function listed(): object[] {
  return [
    { id: 'own', summary: 'Dana', accessRole: 'owner' },
    { id: 'team', summary: 'Acme time off', summaryOverride: 'Team time off', accessRole: 'writer' },
    { id: 'hidden', summary: 'Private hidden', accessRole: 'writerWithoutPrivateAccess' },
    { id: 'holidays', summary: 'Holidays', accessRole: 'reader' },
    { id: 'busy', summary: 'Omar', accessRole: 'freeBusyReader' },
    { id: 'gone', summary: 'Old', accessRole: 'owner', deleted: true },
  ];
}

/** The accounts over a provider that grants this, whose calendars answer these pages in turn, and what was asked. */
function makeAccounts(
  grants: Readonly<Record<string, string>> = ALLOWED,
  pages: HttpAnswer[] = [answer({ items: listed() })],
  client: KeptClient = makeCopyClient(),
): { accounts: GoogleAccounts; provider: MemoryProvider; asked: HttpRequest[] } {
  const [provider, [send, asked]] = [new MemoryProvider(), answersInTurn(...pages)];
  provider.grants = grants;
  return { accounts: new GoogleAccounts(client, makeReturns(), { fetcher: provider.fetch, send }), provider, asked };
}

/** What comes of an answer to these accounts. */
function given({ accounts }: ReturnType<typeof makeAccounts>): Promise<CalendarsGiven> {
  return accounts.given(makeAnswer(), makeProof());
}

/** A connecting that failed for this reason. */
function failed(reason: string): CalendarsGiven {
  return { ok: false, why: 'failed', reason };
}

test('AC1: the browser is sent to choose an account and allow its calendars and their events, for good', () => {
  const asked = { challenge: 'challenge-1', state: 'state-1', nonce: 'nonce-1' };
  const url = new URL(makeAccounts().accounts.startUrl(asked));
  assert.equal(`${url.origin}${url.pathname}`, 'https://accounts.google.com/o/oauth2/v2/auth');
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    ...{ client_id: 'client-1', response_type: 'code', redirect_uri: 'http://127.0.0.1:63300/auth/back' },
    ...{ scope: `openid email ${LIST} ${EVENTS}`, access_type: 'offline', prompt: 'consent select_account' },
    ...{ code_challenge: 'challenge-1', code_challenge_method: 'S256', state: 'state-1', nonce: 'nonce-1' },
  });
});

test('AC1: the account’s calendars are given with their own names and what Vikha may do in each, and its key', async () => {
  const made = makeAccounts();
  const calendars = [
    { id: 'own', name: 'Dana', right: 'write' },
    { id: 'team', name: 'Team time off', right: 'write' },
    { id: 'hidden', name: 'Private hidden', right: 'write' },
    { id: 'holidays', name: 'Holidays', right: 'read' },
  ];
  assert.deepEqual(await given(made), {
    ok: true,
    grant: { account: makeEmail(), client: 'client-1', calendars, key: 'key-1' },
  });
  const [request] = made.asked;
  const url = new URL(request?.url ?? '');
  assert.deepEqual(
    [`${url.origin}${url.pathname}`, url.searchParams.get('maxResults'), request?.headers],
    [
      'https://www.googleapis.com/calendar/v3/users/me/calendarList',
      '250',
      { Authorization: 'Bearer provider-access' },
    ],
  );
});

test('AC1: a list of several pages is read to its end', async () => {
  const [first, ...rest] = listed();
  const made = makeAccounts(ALLOWED, [answer({ items: [first], nextPageToken: 'page-2' }), answer({ items: rest })]);
  const came = await given(made);
  assert.deepEqual(
    [
      came.ok ? came.grant.calendars.length : came,
      made.asked.map(({ url }) => new URL(url).searchParams.get('pageToken')),
    ],
    [4, [null, 'page-2']],
  );
});

test('a person who left a scope out, or an account that gives no lasting access, connects nothing', async () => {
  const notAllowed = {
    ok: false,
    why: 'notAllowed',
    reason:
      'Vikha was not let in to the calendars; connect again and allow both the list of calendars and their events',
  };
  const grants = [{ ...ALLOWED, scope: `openid ${LIST}` }, { ...ALLOWED, scope: `openid ${EVENTS}` }, {}];
  const answers = await Promise.all(grants.map((one) => given(makeAccounts(one))));
  assert.deepEqual(answers, [notAllowed, notAllowed, notAllowed]);
  assert.deepEqual(
    await given(makeAccounts({ scope: ALLOWED.scope })),
    failed('Google gave no lasting access to the calendars; connect again'),
  );
});

test('an account with no calendar Vikha may read says so', async () => {
  const [busy, gone] = listed().slice(-2);
  assert.deepEqual(await given(makeAccounts(ALLOWED, [answer({ items: [busy, gone] })])), {
    ok: false,
    why: 'noCalendars',
    reason: 'This account has no calendar whose events Vikha may read; choose another account',
  });
});

test('Google’s own refusal is told in its words, and a project that may not read calendars says what to turn on', async () => {
  const refused = makeAccounts();
  refused.provider.refusal = { status: 400, body: { error: 'invalid_grant', error_description: 'Code was used' } };
  assert.deepEqual([await given(refused), refused.asked], [failed('Code was used'), []]);
  const turnedOff =
    'Google refused the calendars; turn on the Google Calendar API in the project of this copy’s Google client, then connect again';
  assert.deepEqual(await given(makeAccounts(ALLOWED, [answer('no', 403)])), failed(turnedOff));
  await assert.rejects(given(makeAccounts(ALLOWED, [answer('no', 500)])), /HTTP 500/);
});

test('a client whose secret cannot be opened asks nobody and says what to do', async () => {
  const made = makeAccounts(ALLOWED, [], { ...makeCopyClient(), secret: () => null });
  const reason = 'This copy can no longer read the secret of its Google client; ask its owner to enter it again';
  assert.deepEqual([await given(made), made.provider.asked, made.asked], [failed(reason), [], []]);
  const calendar = made.accounts.opened('key-1', 'team', 'Europe/Kyiv');
  await assert.rejects(calendar.events(), { message: reason });
  await assert.rejects(calendar.change({ kind: 'remove', event: 'event-1', offs: [] }), { message: reason });
});

test('a calendar is read with the account’s key and the copy’s client', async () => {
  const pages = [answer({ access_token: 'access-1', expires_in: 3600 }), answer({ items: [] })];
  const { accounts, asked } = makeAccounts(ALLOWED, pages);
  const calendar = accounts.opened('key-1', 'team', 'Europe/Kyiv');
  assert.deepEqual([calendar.key, await calendar.events()], ['team', []]);
  assert.deepEqual(
    asked.map(({ method, body, headers }) => [method, body ?? headers?.['Authorization']]),
    [
      ['POST', 'client_id=client-1&client_secret=client-secret-1&refresh_token=key-1&grant_type=refresh_token'],
      ['GET', 'Bearer access-1'],
    ],
  );
});
