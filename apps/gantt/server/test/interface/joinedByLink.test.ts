// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Joining by an invitation's link in a browser that holds several sign-ins: the workspace opens under the account that
 * joined, moved out of any other that had entered it.
 *
 * @remarks
 * Called without a socket, as the router answers, over the copy in memory of `test/waiting.ts`: Omar is in Quillbrook,
 * which Nadia owns, and joins Acme, which another account of the browser has entered.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { makeEmail } from '../factories.ts';
import { openAt, pickAt, said } from '../hostBrowser.ts';
import { makeSentInvitation } from '../inviting.ts';
import { makeSession, makeSignedIn } from '../signingIn.ts';
import { makeEntered } from '../switching.ts';
import { heldAs, holding, holdingBefore, invited, madeMember, makeOmar, NET, waitingCopy } from '../waiting.ts';

/** The copy a browser joins on. */
type Copy = Awaited<ReturnType<typeof waitingCopy>>;

/** Acme and Quillbrook as a browser remembers entering them. */
const [ACME, QUILLBROOK] = [makeEntered({ id: 'workspace-1' }), makeEntered({ id: 'quill-1', name: 'Quillbrook' })];

/** Nadia's account, the owner of Quillbrook. */
function makeNadia(): ReturnType<typeof makeSignedIn> {
  return makeSignedIn({ id: 'person-4', email: makeEmail('nadia'), name: 'Nadia' });
}

/** The copy where Omar is in Quillbrook and has a link into Acme, the token of it `token`. */
async function omarHasLink(account = makeOmar()): Promise<Copy> {
  const copy = await waitingCopy({ account });
  await madeMember(copy, 'quill-1');
  await copy.store.send('workspace-1', { ...makeSentInvitation('token'), digest: 'sha:token' });
  return copy;
}

/** The link opened at this address and accepted there: the status of the accept. */
async function joinedAt({ browser }: Copy, origin = NET): Promise<number> {
  await browser.ask(`${origin}/api/invitations/read`, { method: 'POST', body: { token: 'token' } });
  return (await browser.ask(`${origin}/api/invitations/accept`, { method: 'POST' })).status;
}

/** The name of the person the copy's own address is served to. */
async function servedTo({ browser }: Copy): Promise<string | undefined> {
  return said(await browser.ask(`${NET}/api/session`)).person?.name;
}

/** Omar joins: whom the copy is served to before it, the status, whom it is served to after, the workspace open. */
async function servedAround(copy: Copy): Promise<unknown[]> {
  const [before, joined] = [await servedTo(copy), await joinedAt(copy)];
  return [before, joined, await servedTo(copy), await openAt(copy.browser, NET)];
}

/** Omar joins, then Quillbrook is picked: each one's status and whom the copy is served to then, and the sessions ended. */
async function joinedThenPicked(copy: Copy): Promise<unknown[]> {
  const joined = [await joinedAt(copy), await servedTo(copy)];
  return [...joined, await pickAt(copy.browser, NET, 'quill-1'), await servedTo(copy), copy.identities.ended];
}

for (const [first, danaAt, omarAt] of [
  ['the other account', 1, 2],
  ['the one that joined', 2, 1],
] as const)
  test(`the workspace opens for whoever joined by the link, when ${first} signed in first`, async () => {
    const copy = await omarHasLink();
    const dana = heldAs(copy, makeSignedIn(), { at: danaAt });
    holding(copy, NET, [dana, heldAs(copy, makeOmar(), { at: omarAt, entered: [QUILLBROOK] })], 'quill-1');
    assert.deepEqual(await servedAround(copy), ['Omar', 200, 'Omar', 'Acme']);
  });

test('the sign-in the workspace is moved out of keeps its others, and its session', async () => {
  const copy = await omarHasLink();
  const nadia = heldAs(copy, makeNadia(), { entered: [ACME, QUILLBROOK] });
  holding(copy, NET, [nadia, heldAs(copy, makeOmar(), { entered: [] })]);
  assert.deepEqual(await joinedThenPicked(copy), [200, 'Omar', 200, 'Nadia', []]);
});

test('a sign-in left with no workspace leaves the browser, its session ended at the server', async () => {
  const copy = await omarHasLink();
  holding(copy, NET, [heldAs(copy, makeSignedIn()), heldAs(copy, makeOmar(), { entered: [QUILLBROOK] })], 'quill-1');
  const joined = await joinedAt(copy);
  const kept = copy.browser.names(new URL(NET).hostname);
  assert.deepEqual(
    [joined, kept, copy.identities.ended],
    [200, ['vikha_on_a9a6d085e8bbd4327b297', 'vikha_workspace'], ['access-person-1']],
  );
});

test('the sign-in the workspace is moved out of stays signed in when its session was renewed on the way', async () => {
  const copy = await omarHasLink(makeSignedIn());
  await invited(copy, 'quill-1', makeEmail());
  const dana = heldAs(copy, makeSignedIn(), { entered: [ACME, QUILLBROOK] });
  holding(copy, NET, [dana, heldAs(copy, makeOmar(), { entered: [] })]);
  await copy.browser.ask(`${NET}/api/workspaces`);
  copy.identities.live.delete('access-person-1');
  copy.identities.renewals.set('refresh-person-1', makeSession({ access: 'access-7', refresh: 'refresh-7' }));
  const joined = await joinedAt(copy, 'https://quillbrook.vikha.acme.example');
  const waiting = said(await copy.browser.ask(`${NET}/api/invitations`)).invitations;
  assert.deepEqual([joined, waiting.map(({ workspace }) => workspace.name)], [200, ['Quillbrook']]);
});

test('the session kept before the browser kept several, renewed as its person joins, is kept', async () => {
  const copy = await omarHasLink();
  const [access, refresh] = ['vikha_access=access-0; Path=/', 'vikha_refresh=refresh-1; Path=/'];
  copy.browser.keep(new URL(NET).hostname, [access, refresh]);
  const joined = await joinedAt(copy);
  assert.deepEqual([joined, await servedTo(copy), await openAt(copy.browser, NET)], [200, 'Omar', 'Acme']);
});

test('the workspace opens for whoever joined by the link in the session a browser kept before it kept several', async () => {
  const copy = await omarHasLink();
  holding(copy, NET, [heldAs(copy, makeSignedIn())], 'quill-1');
  holdingBefore(copy, makeOmar());
  assert.deepEqual(await servedAround(copy), ['Omar', 200, 'Omar', 'Acme']);
});

test('a sign-in keeps its other workspaces and its session when who joined is in the session kept before several', async () => {
  const copy = await omarHasLink();
  holding(copy, NET, [heldAs(copy, makeNadia(), { entered: [ACME, QUILLBROOK] })]);
  holdingBefore(copy, makeOmar());
  assert.deepEqual(await joinedThenPicked(copy), [200, 'Omar', 200, 'Nadia', []]);
});

test('a sign-in left with no workspace is dropped and ended when who joined is in the session kept before several', async () => {
  const copy = await omarHasLink();
  holding(copy, NET, [heldAs(copy, makeSignedIn())], 'quill-1');
  holdingBefore(copy, makeOmar());
  const joined = await joinedAt(copy);
  assert.deepEqual(
    [joined, copy.browser.names(new URL(NET).hostname), copy.identities.ended],
    [200, ['vikha_access', 'vikha_workspace'], ['access-person-1']],
  );
});
