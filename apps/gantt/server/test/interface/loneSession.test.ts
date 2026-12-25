// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The lone session, the one a browser kept in `vikha_access` and `vikha_refresh` before it kept several: one that names
 * nobody on this copy changes nothing of what the copy offers and leaves the browser once the page asks who is there,
 * and a live one keeps its browser at the copy's own address.
 *
 * @remarks
 * Called without a socket. On the copy with no sign-in Ola, entered by name, is in Acme and Quillbrook. On the one with
 * sign-in (`test/waiting.ts`) Dana is in both as well, and Omar in no workspace.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { openLine } from '../../src/interface/signIns.ts';
import { makeEmail } from '../factories.ts';
import { answer } from '../http.ts';
import { ACME, enterAt, HOME, hostBrowser, pickAt, QUILLBROOK, said, type HostBrowser } from '../hostBrowser.ts';
import { DROPPED, givenDead, LONE, loneNames, loneSet } from '../lone.ts';
import { answeredBy, makeAuthUser, makeGoogleAccount, makeSession, makeSignedIn } from '../signingIn.ts';
import { heldAs, holding, holdingLone, invited, makeOmar, NET, waitingCopy } from '../waiting.ts';

/** The copy with sign-in these tests ask. */
type Copy = Awaited<ReturnType<typeof waitingCopy>>;

/** Acme's address on the copy with sign-in, and Quillbrook's, where Dana is too. */
const [NET_ACME, NET_QUILLBROOK] = ['https://acme.vikha.acme.example', 'https://quillbrook.vikha.acme.example'];

/** The switch to Acme, and the add of Studio. */
const [TO_ACME, ADD_STUDIO] = [
  { method: 'PUT', body: { workspace: 'workspace-1' } },
  { method: 'POST', body: { name: 'Studio', address: 'studio' } },
];

/** A browser that entered a copy with no sign-in by a name, Acme open. */
async function namedBrowser(): Promise<HostBrowser> {
  const browser = await hostBrowser({ signIn: null });
  await enterAt(browser, HOME);
  await pickAt(browser, HOME, 'workspace-1');
  return browser;
}

/** The copy with sign-in, its browser holding Dana's sign-in that entered Acme, open unless told, and a dead lone session. */
async function danaBesideDead(open?: string): Promise<Copy> {
  const copy = await waitingCopy();
  holding(copy, NET, [heldAs(copy, makeSignedIn())], open);
  givenDead(copy.browser, NET);
  return copy;
}

/** The copy with sign-in, its browser holding the session of Omar, in no workspace, as its lone one. */
async function omarAlone(): Promise<Copy> {
  const copy = await waitingCopy();
  await invited(copy);
  holdingLone(copy, makeOmar());
  return copy;
}

test('with no sign-in a switch, «Add» and the list say where each workspace opens, whatever lone session is sent', async () => {
  const browser = await namedBrowser();
  givenDead(browser, HOME);
  const switched = await browser.ask(`${HOME}/api/session`, { method: 'PUT', body: { workspace: 'quill-1' } });
  givenDead(browser, HOME);
  const added = await browser.ask(`${HOME}/api/workspaces`, ADD_STUDIO);
  givenDead(browser, HOME);
  const list = await browser.ask(`${HOME}/api/workspaces`);
  assert.deepEqual(
    [said(switched).url, added.status, said(added).url, said(list).workspaces.map(({ url }) => url)],
    [QUILLBROOK, 201, 'https://studio.vikha.local', [ACME, QUILLBROOK, 'https://studio.vikha.local']],
  );
});

test('with no sign-in the session’s answer alone takes both cookies of a lone session, once', async () => {
  const browser = await namedBrowser();
  givenDead(browser, HOME);
  await browser.ask(`${HOME}/api/session`, TO_ACME);
  const switched = loneNames(browser, HOME);
  await browser.ask(`${HOME}/api/session`);
  await browser.ask(`${HOME}/api/session`);
  assert.deepEqual([switched, loneSet(browser), loneNames(browser, HOME)], [LONE, DROPPED, []]);
});

test('a lone session sent as its refresh token alone is taken too, and a cookie with no value is none', async () => {
  const browser = await namedBrowser();
  browser.keep('vikha.local', ['vikha_access=; Path=/']);
  await browser.ask(`${HOME}/api/session`);
  const before = loneSet(browser);
  browser.keep('vikha.local', ['vikha_refresh=gone-too; Path=/']);
  await browser.ask(`${HOME}/api/session`);
  assert.deepEqual([before, loneSet(browser)], [[], DROPPED]);
});

test('with no sign-in and no workspace open a request is served through the name kept, whatever lone session is sent', async () => {
  const browser = await namedBrowser();
  browser.keep('vikha.local', [openLine(null)]);
  givenDead(browser, HOME);
  const session = await browser.ask(`${HOME}/api/session`);
  browser.keep('vikha.local', [openLine(null)]);
  givenDead(browser, HOME);
  const closed = await browser.ask(`${HOME}/api/workspaces/address?address=studio`);
  assert.deepEqual([session.status, said(session).person?.name, closed.status], [200, 'Ola', 200]);
});

test('the switcher’s list asks the sign-in server of a lone session once, says where each opens and leaves a dead one', async () => {
  const copy = await danaBesideDead('workspace-1');
  const list = await copy.browser.ask(`${NET}/api/workspaces`);
  assert.deepEqual(
    [said(list).workspaces.map(({ name, url }) => [name, url]), loneSet(copy.browser), loneNames(copy.browser, NET)],
    [
      [
        ['Acme', NET_ACME],
        ['Quillbrook', NET_QUILLBROOK],
      ],
      [],
      LONE,
    ],
  );
  assert.deepEqual(copy.identities.checked, ['access-person-1', 'gone']);
});

test('a switch beside a dead lone session leads to the workspace’s address, and leaves it', async () => {
  const copy = await danaBesideDead('workspace-1');
  const switched = await copy.browser.ask(`${NET}/api/session`, TO_ACME);
  assert.deepEqual([said(switched).url, loneNames(copy.browser, NET)], [NET_ACME, LONE]);
});

test('with no workspace open a dead lone session is asked about once, taken, and the session is the kept one’s', async () => {
  const { browser, identities } = await danaBesideDead();
  const { status } = await browser.ask(`${NET}/api/session`);
  assert.deepEqual([status, loneNames(browser, NET), identities.checked], [200, [], ['gone', 'access-person-1']]);
});

test('a dead lone session alone is nobody, and is taken once the page is told so', async () => {
  const { browser } = await waitingCopy();
  givenDead(browser, NET);
  const { status } = await browser.ask(`${NET}/api/plan`);
  const refused = loneSet(browser);
  const session = await browser.ask(`${NET}/api/session`);
  assert.deepEqual([status, refused, session.status, loneSet(browser)], [401, [], 401, DROPPED]);
});

test('beside a sign-in with the open workspace the session’s answer takes a dead lone one, and no list asks again', async () => {
  const { browser, identities } = await danaBesideDead('workspace-1');
  const session = await browser.ask(`${NET}/api/session`);
  const left = loneNames(browser, NET);
  await browser.ask(`${NET}/api/workspaces`);
  await browser.ask(`${NET}/api/workspaces`);
  const dana = 'access-person-1';
  assert.deepEqual([session.status, said(session).person?.name, left], [200, 'Dana', []]);
  assert.deepEqual(identities.checked, [dana, 'gone', dana, dana]);
});

test('cookies of a lone session with no value are none: the sign-in server is not asked, and nothing is dropped', async () => {
  const { browser, identities } = await waitingCopy();
  browser.keep(new URL(NET).hostname, ['vikha_access=; Path=/', 'vikha_refresh=; Path=/']);
  const { status } = await browser.ask(`${NET}/api/workspaces`);
  assert.deepEqual([status, identities.checked, browser.set], [200, [], []]);
});

test('a live lone session keeps its browser at the copy’s own address, beside a kept sign-in too, and stays', async () => {
  const copy = await waitingCopy();
  holding(copy, NET, [heldAs(copy, makeOmar(), { entered: [] })], 'workspace-1');
  holdingLone(copy, makeSignedIn());
  const list = await copy.browser.ask(`${NET}/api/workspaces`);
  const switched = await copy.browser.ask(`${NET}/api/session`, TO_ACME);
  const session = await copy.browser.ask(`${NET}/api/session`);
  assert.deepEqual(
    [said(list).workspaces.map((row) => [row.name, 'url' in row]), switched.body, said(session).person?.name],
    [
      [
        ['Acme', false],
        ['Quillbrook', false],
      ],
      { workspace: { id: 'workspace-1', name: 'Acme' } },
      'Dana',
    ],
  );
  assert.deepEqual([loneSet(copy.browser), loneNames(copy.browser, NET)], [[], ['vikha_access']]);
});

test('a live lone session of an account in no workspace stays: told it is in none, its invitations found', async () => {
  const { browser, identities } = await omarAlone();
  const session = await browser.ask(`${NET}/api/session`);
  const list = await browser.ask(`${NET}/api/workspaces`);
  const closed = await browser.ask(`${NET}/api/plan`);
  const waiting = await browser.ask(`${NET}/api/invitations`);
  assert.deepEqual(
    [said(session).reason, said(list).workspaces, closed.status, said(waiting).invitations],
    ['no-workspace', [], 401, [{ workspace: { name: 'Acme' } }]],
  );
  assert.deepEqual([loneSet(browser), loneNames(browser, NET)], [[], ['vikha_access']]);
  assert.deepEqual(
    identities.checked,
    Array.from({ length: 4 }, () => 'access-person-2'),
  );
});

test('a lone session of an account in none renewed on any way is kept as renewed, set once', async () => {
  const kept: unknown[] = [];
  for (const path of ['/api/workspaces', '/api/plan', '/api/session', '/api/invitations']) {
    const { browser, identities } = await omarAlone();
    browser.keep(new URL(NET).hostname, ['vikha_refresh=refresh-7; Path=/']);
    identities.live.delete('access-person-2');
    identities.renewals.set('refresh-7', makeSession({ access: 'access-8', refresh: 'refresh-8' }));
    await browser.ask(`${NET}${path}`);
    const set = loneSet(browser).map((line) => line.slice(0, line.indexOf(';')));
    kept.push([set, said(await browser.ask(`${NET}/api/session`)).reason]);
  }
  const renewed = [['vikha_access=access-8', 'vikha_refresh=refresh-8'], 'no-workspace'];
  assert.deepEqual(kept, [renewed, renewed, renewed, renewed]);
});

test('while the sign-in server fails to answer nothing is taken, and the request fails', async () => {
  const { browser, identities } = await danaBesideDead();
  identities.person = () => Promise.reject(new Error('The sign-in server is down'));
  const statuses: number[] = [];
  for (const path of ['/api/session', '/api/workspaces', '/api/plan', '/api/invitations'])
    statuses.push((await browser.ask(`${NET}${path}`)).status);
  assert.deepEqual([statuses, loneSet(browser), loneNames(browser, NET)], [[500, 500, 500, 500], [], LONE]);
});

test('a sign-in server that answers «not now» has said nothing: a lone session stays, and is served once it answers', async () => {
  const { browser, identities } = await waitingCopy();
  browser.keep(new URL(NET).hostname, ['vikha_access=access-0; Path=/', 'vikha_refresh=refresh-0; Path=/']);
  const ranOut = answer({ code: 403, error_code: 'bad_jwt', msg: 'invalid JWT' }, 403);
  const renewed = answer({ access_token: 'access-2', refresh_token: 'refresh-2' });
  const busy = answer({ code: 429, error_code: 'over_request_rate_limit', msg: 'Request rate limit reached' }, 429);
  answeredBy(identities, ranOut, busy, ranOut, renewed, answer(makeAuthUser(makeGoogleAccount())));
  const failed = await browser.ask(`${NET}/api/session`);
  const left = loneNames(browser, NET);
  const served = await browser.ask(`${NET}/api/session`);
  assert.deepEqual([failed.status, left, served.status, said(served).person?.name], [500, LONE, 200, 'Dana Reyes']);
});

test('signing out through a lone session ends it, renewed on the way, and brings nothing of it back', async () => {
  const { browser, identities } = await waitingCopy({ account: makeSignedIn({ email: makeEmail() }) });
  browser.keep(new URL(NET).hostname, ['vikha_refresh=refresh-1; Path=/']);
  const { status } = await browser.ask(`${NET}/api/sign-out`, { method: 'POST' });
  assert.deepEqual([status, identities.ended, loneSet(browser)], [204, ['access-2'], DROPPED]);
});
