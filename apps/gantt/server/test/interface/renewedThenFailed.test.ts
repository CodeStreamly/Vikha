// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A session renewed on the way to an answer that then fails (#708): the new pair reaches the browser all the same, so
 * its person stays signed in, whichever of the browser's sessions fails and whichever is answered first.
 *
 * @remarks
 * Called without a socket over the copy of `test/waiting.ts`, on the internet. Dana, in Acme, and Omar, in Quillbrook,
 * are both kept, and both access tokens ran out. The sign-in server renews Dana's once, as the real one does, and says
 * «not now» to the other.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { signInsIn } from '../../src/interface/signInCookies.ts';
import { said } from '../hostBrowser.ts';
import { DROPPED, loneNames, loneSet } from '../lone.ts';
import { makeSession, makeSignedIn } from '../signingIn.ts';
import { makeEntered } from '../switching.ts';
import { heldAs, holding, madeMember, makeOmar, NET, waitingCopy } from '../waiting.ts';

/** The copy these tests ask. */
type Copy = Awaited<ReturnType<typeof waitingCopy>>;

/** The address of Acme, and the switch to it. */
const [ACME, TO_ACME] = [
  'https://acme.vikha.acme.example',
  { method: 'PUT', body: { workspace: 'workspace-1' } },
] as const;

/** The sign-in server says «not now» to this refresh token, and renews Dana's, after that when it is late. */
function busyFor({ identities }: Copy, busy: string, { isLate = false } = {}): void {
  const failed = Promise.withResolvers<null>();
  identities.renewals.set('refresh-person-1', makeSession({ access: 'access-7', refresh: 'refresh-7' }));
  const renew = identities.renew.bind(identities);
  identities.renew = async (refresh) => {
    if (refresh === busy) {
      failed.resolve(null);
      throw new Error('Not now');
    }
    if (isLate) await failed.promise.then(() => new Promise(setImmediate));
    return renew(refresh);
  };
}

/** The copy, its browser keeping both sign-ins with their access tokens run out, Acme open. */
async function bothRanOut(): Promise<Copy> {
  const copy = await waitingCopy({ account: makeSignedIn() });
  await madeMember(copy, 'quill-1');
  const omar = heldAs(copy, makeOmar(), { entered: [makeEntered({ id: 'quill-1' })] });
  holding(copy, NET, [heldAs(copy, makeSignedIn()), omar], 'workspace-1');
  copy.identities.live.clear();
  return copy;
}

/** Who the session says is signed in at the copy's own address, and its status. */
async function whoAfter({ browser }: Copy): Promise<unknown> {
  const session = await browser.ask(`${NET}/api/session`);
  return [session.status, said(session).person?.name];
}

/** The status this route answers with, and who the session says is signed in after it. */
async function askedThenWho(copy: Copy, path: string, call = {}): Promise<unknown> {
  const { status } = await copy.browser.ask(`${NET}${path}`, call);
  return [status, await whoAfter(copy)];
}

/** The answer failed, and Dana is signed in all the same. */
const KEPT = [500, [200, 'Dana']];

test('the list, the invitations or a switch that fails on another sign-in keeps the one renewed', async () => {
  const answered: unknown[] = [];
  for (const [path, call] of [
    ['/api/workspaces', {}],
    ['/api/invitations', {}],
    ['/api/session', TO_ACME],
  ] as const) {
    const copy = await bothRanOut();
    busyFor(copy, 'refresh-person-2');
    answered.push(await askedThenWho(copy, path, call));
  }
  assert.deepEqual(answered, [KEPT, KEPT, KEPT]);
});

test('the one renewed is kept when its answer comes after the failure', async () => {
  const answered: unknown[] = [];
  for (const path of ['/api/workspaces', '/api/invitations']) {
    const copy = await bothRanOut();
    busyFor(copy, 'refresh-person-2', { isLate: true });
    answered.push(await askedThenWho(copy, path));
  }
  assert.deepEqual(answered, [KEPT, KEPT]);
});

test('at a workspace’s address the first sign-in renewed is kept when the next one fails', async () => {
  const copy = await waitingCopy({ account: makeOmar() });
  const slots = [`a${'0'.repeat(20)}`, `a${'f'.repeat(20)}`] as const;
  const omar = heldAs(copy, makeOmar(), { slot: slots[0], entered: [] });
  holding(copy, NET, [omar, heldAs(copy, makeSignedIn(), { slot: slots[1], entered: [] })]);
  await copy.browser.ask(`${NET}/api/workspaces`);
  await madeMember(copy, 'quill-1');
  copy.identities.live.clear();
  copy.identities.renewals.set('refresh-person-2', makeSession({ access: 'access-7', refresh: 'refresh-7' }));
  busyFor(copy, 'refresh-person-1');
  const { status } = await copy.browser.ask(`${ACME}/api/plan`);
  const line = copy.browser.set.filter((one) => one.startsWith(`vikha_on_${slots[0]}`)).at(-1) ?? '';
  const [kept] = signInsIn(line.replace('vikha_on_', 'vikha_in_'));
  assert.equal(status, 500);
  assert.partialDeepStrictEqual(kept?.way, { session: { access: 'access-7', refresh: 'refresh-7' } });
  assert.deepEqual(await whoAfter(copy), [200, 'Omar']);
});

test('a kept sign-in renewed stays when the lone session beside it fails', async () => {
  const copy = await bothRanOut();
  holding(copy, NET, [heldAs(copy, makeOmar(), { entered: [makeEntered({ id: 'quill-1' })] })]);
  copy.identities.live.delete('access-person-1');
  copy.browser.keep(new URL(NET).hostname, ['vikha_refresh=refresh-lone; Path=/']);
  busyFor(copy, 'refresh-lone');
  assert.deepEqual(await askedThenWho(copy, '/api/workspaces'), KEPT);
});

test('a session renewed whose person the server then fails to name is kept, the lone one too', async () => {
  const answered: unknown[] = [];
  for (const isLone of [false, true]) {
    const copy = await waitingCopy({ account: makeSignedIn() });
    if (isLone) copy.browser.keep(new URL(NET).hostname, ['vikha_refresh=refresh-person-1; Path=/']);
    else holding(copy, NET, [heldAs(copy, makeSignedIn())], 'workspace-1');
    copy.identities.live.clear();
    busyFor(copy, 'none');
    const person = copy.identities.person.bind(copy.identities);
    copy.identities.person = (access) => (access === 'access-7' ? Promise.reject(new Error('Down')) : person(access));
    const { status } = await copy.browser.ask(`${NET}/api/plan`);
    copy.identities.person = person;
    answered.push([status, await whoAfter(copy)]);
  }
  assert.deepEqual(answered, [KEPT, KEPT]);
});

test('a lone session renewed that cannot be ended is kept as renewed, and ended by the next request', async () => {
  const copy = await waitingCopy({ account: makeOmar({ emailVerified: false }) });
  copy.browser.keep(new URL(NET).hostname, ['vikha_access=access-0; Path=/', 'vikha_refresh=refresh-1; Path=/']);
  const end = copy.identities.end.bind(copy.identities);
  copy.identities.end = () => Promise.reject(new Error('Down'));
  const failed = await copy.browser.ask(`${NET}/api/session`);
  copy.identities.end = end;
  const { status } = await copy.browser.ask(`${NET}/api/session`);
  assert.deepEqual(
    [failed.status, status, copy.identities.ended, loneNames(copy.browser, NET)],
    [500, 401, ['access-2'], []],
  );
});

test('two sessions renewed for one answer are both kept', async () => {
  const copy = await bothRanOut();
  busyFor(copy, 'none');
  copy.identities.renewals.set('refresh-person-2', makeSession({ access: 'access-8', refresh: 'refresh-8' }));
  await copy.browser.ask(`${NET}/api/workspaces`);
  const lines = copy.browser.set.filter((line) => line.startsWith('vikha_on_'));
  const kept = lines.flatMap((line) => signInsIn(line.replace('vikha_on_', 'vikha_in_')));
  const access = kept.map(({ way }) => (way.kind === 'account' ? way.session.access : null));
  assert.deepEqual(new Set(access), new Set(['access-7', 'access-8']));
});

test('a kept session renewed by the question who is signed in is kept', async () => {
  const copy = await bothRanOut();
  busyFor(copy, 'none');
  const dana = [200, 'Dana'];
  assert.deepEqual([await whoAfter(copy), await whoAfter(copy)], [dana, dana]);
});

test('a lone session renewed and then ended leaves with one line for each of its cookies', async () => {
  const account = makeOmar({ emailVerified: false });
  const { browser, identities } = await waitingCopy({ on: 'alone', account });
  browser.keep(new URL(NET).hostname, ['vikha_refresh=refresh-1; Path=/']);
  await browser.ask(`${NET}/api/session`);
  assert.deepEqual([identities.ended, loneSet(browser)], [['access-2'], DROPPED]);
});
