// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A lone session beside a kept sign-in that holds the open workspace (#708): `GET /api/session` asks about it too, and
 * its answer is the kept one's whatever comes of that.
 *
 * @remarks
 * Called without a socket over the copy of `test/waiting.ts`, on the internet. Dana owns Acme, open in her browser.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { said } from '../hostBrowser.ts';
import { givenDead, LONE, loneNames, loneSet } from '../lone.ts';
import { makeSession, makeSignedIn } from '../signingIn.ts';
import { heldAs, holding, holdingLone, makeOmar, NET, waitingCopy } from '../waiting.ts';

/** The copy these tests ask. */
type Copy = Awaited<ReturnType<typeof waitingCopy>>;

/** The browser that keeps Dana's sign-in with Acme open. */
async function danaOpen(): Promise<Copy> {
  const copy = await waitingCopy();
  holding(copy, NET, [heldAs(copy, makeSignedIn())], 'workspace-1');
  return copy;
}

/** The status and the person of the session's answer. */
async function whoIn({ browser }: Copy): Promise<[number, string | undefined]> {
  const answer = await browser.ask(`${NET}/api/session`);
  return [answer.status, said(answer).person?.name];
}

test('while the sign-in server says nothing of the lone session the page is still told who it is, and it stays', async () => {
  const copy = await danaOpen();
  givenDead(copy.browser, NET);
  const down = new Error('The sign-in server is down');
  copy.identities.renew = () => Promise.reject(down);
  assert.deepEqual([await whoIn(copy), loneNames(copy.browser, NET)], [[200, 'Dana'], LONE]);
  assert.deepEqual(
    copy.reports.map(([error]) => error),
    [down],
  );
});

test('a live lone session stays, and changes nothing in the answer', async () => {
  const copy = await danaOpen();
  const alone = await copy.browser.ask(`${NET}/api/session`);
  holdingLone(copy, makeOmar());
  const beside = await copy.browser.ask(`${NET}/api/session`);
  assert.deepEqual([beside, loneSet(copy.browser)], [alone, []]);
  assert.deepEqual(loneNames(copy.browser, NET), ['vikha_access']);
});

test('one renewed on the way is kept as renewed', async () => {
  const copy = await danaOpen();
  holdingLone(copy, makeOmar());
  givenDead(copy.browser, NET);
  const renewed = makeSession({ access: 'access-person-2', refresh: 'refresh-8' });
  copy.identities.renewals.set('gone-too', renewed);
  assert.deepEqual(await whoIn(copy), [200, 'Dana']);
  assert.deepEqual(
    loneSet(copy.browser).map((line) => line.slice(0, line.indexOf(';'))),
    ['vikha_access=access-person-2', 'vikha_refresh=refresh-8'],
  );
});

test('a live one of an account nobody vouches for is ended at the sign-in server, then taken', async () => {
  const copy = await danaOpen();
  holdingLone(copy, makeOmar({ emailVerified: false }));
  assert.deepEqual(await whoIn(copy), [200, 'Dana']);
  assert.deepEqual([copy.identities.ended, loneNames(copy.browser, NET)], [['access-person-2'], []]);
});
