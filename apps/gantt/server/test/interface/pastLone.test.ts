// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A request that finds its lone session dead (#708): the three that ask who is there go on to a sign-in the browser
 * keeps, every other is refused, so nothing is written, made or ended as another person; and a live session of an
 * account nobody vouches for is ended at the sign-in server before the browser loses it.
 *
 * @remarks
 * Called without a socket over the copy of `test/waiting.ts`, on the internet. Dana owns Acme, the copy's first.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { said } from '../hostBrowser.ts';
import { givenDead, LONE, loneNames } from '../lone.ts';
import { makeSignedIn } from '../signingIn.ts';
import { heldAs, holding, holdingLone, invited, madeMember, makeOmar, NET, waitingCopy } from '../waiting.ts';
import { makeEmail } from '../factories.ts';

/** The copy these tests ask. */
type Copy = Awaited<ReturnType<typeof waitingCopy>>;

/** The add of Studio. */
const ADD_STUDIO = { method: 'POST', body: { name: 'Studio', address: 'studio' } };

/** The browser of a page Dana's lone session served until it ended, Omar's sign-in kept in it; both are in Acme. */
async function danaEnded(): Promise<Copy> {
  const copy = await waitingCopy();
  await madeMember(copy);
  holding(copy, NET, [heldAs(copy, makeOmar())]);
  givenDead(copy.browser, NET);
  return copy;
}

/** A browser whose lone session is live and of an account whose address nobody vouches for. */
async function unprovenAlone(): Promise<Copy> {
  const copy = await waitingCopy();
  holdingLone(copy, makeSignedIn({ ways: ['email'] }));
  return copy;
}

test('a write, a read of the plan or an add past a dead lone session is refused, no other sign-in asked about', async () => {
  const answered: unknown[] = [];
  for (const [path, call] of [
    ['/api/profile', { method: 'PUT', body: { person: null, name: 'Dana R.' } }],
    ['/api/plan', {}],
    ['/api/workspaces', ADD_STUDIO],
    ['/api/workspaces/address?address=studio', {}],
  ] as const) {
    const { browser, identities } = await danaEnded();
    const { status } = await browser.ask(`${NET}${path}`, call);
    answered.push([status, identities.checked, loneNames(browser, NET)]);
  }
  const refused = [401, ['gone'], LONE];
  assert.deepEqual(answered, [refused, refused, refused, refused]);
});

test('signing out past a dead lone session is refused, and ends no other person’s session', async () => {
  const { browser, identities } = await danaEnded();
  const { status } = await browser.ask(`${NET}/api/sign-out`, { method: 'POST' });
  const { person } = said(await browser.ask(`${NET}/api/session`));
  assert.deepEqual([status, identities.ended, person?.name], [401, [], 'Omar']);
});

test('a switch or an accept past a dead lone session is refused, and opens and uses up nothing', async () => {
  const copy = await danaEnded();
  await invited(copy, 'quill-1');
  const switching = { method: 'PUT', body: { workspace: 'workspace-1' } };
  const accepting = { method: 'POST', body: { workspace: 'quill-1', email: makeEmail('omar') } };
  const switched = await copy.browser.ask(`${NET}/api/session`, switching);
  const accepted = await copy.browser.ask(`${NET}/api/invitations/accept-open`, accepting);
  const kept = [loneNames(copy.browser, NET), copy.browser.names(new URL(NET).hostname).includes('vikha_workspace')];
  const waiting = said(await copy.browser.ask(`${NET}/api/invitations`)).invitations;
  assert.deepEqual(
    [switched.status, switched.body, accepted.status, kept, waiting.map(({ workspace }) => workspace.name)],
    [401, { error: 'Sign in first' }, 401, [LONE, false], ['Quillbrook']],
  );
});

test('who is there, their workspaces and their invitations are answered past a dead lone session, taken by the first', async () => {
  const [session, list, invitations] = [await danaEnded(), await danaEnded(), await danaEnded()];
  await invited(invitations, 'quill-1');
  const answers = [
    said(await session.browser.ask(`${NET}/api/session`)).person?.name,
    said(await list.browser.ask(`${NET}/api/workspaces`)).workspaces.map(({ name, current }) => [name, current]),
    said(await invitations.browser.ask(`${NET}/api/invitations`)).invitations.map(({ workspace }) => workspace.name),
  ];
  assert.deepEqual(answers, ['Omar', [['Acme', true]], ['Quillbrook']]);
  assert.deepEqual(
    [session, list, invitations].map(({ browser }) => loneNames(browser, NET)),
    [[], LONE, LONE],
  );
});

test('an add through a kept sign-in says where the workspace opens, whatever dead lone session is beside it', async () => {
  const copy = await waitingCopy();
  holding(copy, NET, [heldAs(copy, makeSignedIn())], 'workspace-1');
  givenDead(copy.browser, NET);
  const added = await copy.browser.ask(`${NET}/api/workspaces`, ADD_STUDIO);
  assert.deepEqual(
    [added.status, said(added).url, loneNames(copy.browser, NET)],
    [201, 'https://studio.vikha.acme.example', LONE],
  );
});

test('while the sign-in server says nothing of a lone session beside, an add fails with nothing made', async () => {
  const copy = await waitingCopy();
  holding(copy, NET, [heldAs(copy, makeSignedIn())], 'workspace-1');
  givenDead(copy.browser, NET);
  copy.identities.renew = () => Promise.reject(new Error('The sign-in server is down'));
  const { status } = await copy.browser.ask(`${NET}/api/workspaces`, ADD_STUDIO);
  const beside = copy.named.first.store.beside.map(({ name }) => name);
  assert.deepEqual([status, beside, loneNames(copy.browser, NET).length], [500, ['Quillbrook'], 2]);
});

test('at a workspace’s own address a dead lone session refuses nothing', async () => {
  const copy = await waitingCopy();
  const at = 'https://quillbrook.vikha.acme.example';
  holding(copy, NET, [heldAs(copy, makeSignedIn())]);
  await copy.browser.ask(`${NET}/api/workspaces`);
  givenDead(copy.browser, at);
  const { status } = await copy.browser.ask(`${at}/api/session`, { method: 'PUT', body: { workspace: 'workspace-1' } });
  assert.equal(status, 200);
});

test('a live lone session of an account nobody vouches for is ended at the server, then taken', async () => {
  const { browser, identities } = await unprovenAlone();
  const { status } = await browser.ask(`${NET}/api/session`);
  assert.deepEqual([status, identities.ended, loneNames(browser, NET)], [401, ['access-person-1'], []]);
});

test('one renewed on the way is ended by its new token, the one it carried having run out', async () => {
  const { browser, identities } = await waitingCopy({ account: makeOmar({ emailVerified: false }) });
  browser.keep(new URL(NET).hostname, ['vikha_access=access-0; Path=/', 'vikha_refresh=refresh-1; Path=/']);
  const { status } = await browser.ask(`${NET}/api/plan`);
  assert.deepEqual([status, identities.ended, loneNames(browser, NET)], [401, ['access-2'], LONE]);
});

test('while such a session cannot be ended the request fails and the browser keeps it', async () => {
  const { browser, identities } = await unprovenAlone();
  identities.end = () => Promise.reject(new Error('The sign-in server is down'));
  const { status } = await browser.ask(`${NET}/api/session`);
  assert.deepEqual([status, loneNames(browser, NET)], [500, ['vikha_access']]);
});
