// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A page left open past its lone session (#708): every request of it that acts is refused, not only the first, until
 * the page asks who is there, which takes the dead session and says whom it is open for from then on.
 *
 * @remarks
 * Called without a socket over the copy of `test/waiting.ts`, on the internet. The page was Dana's, whose lone session
 * ended; the browser keeps Omar's sign-in too, and both are in Acme.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { makeEmail } from '../factories.ts';
import { said } from '../hostBrowser.ts';
import { givenDead, LONE, loneNames } from '../lone.ts';
import { makeSignedIn } from '../signingIn.ts';
import { makeEntered } from '../switching.ts';
import { heldAs, holding, madeMember, makeOmar, NET, waitingCopy } from '../waiting.ts';

/** The copy these tests ask. */
type Copy = Awaited<ReturnType<typeof waitingCopy>>;

/** What was open when the session ended: nothing, or Acme, which Omar's sign-in never entered here. */
const OPEN = [undefined, 'workspace-1'];

/** The browser of Dana's page, her lone session dead, Omar's sign-in kept in it. */
async function danaEnded(open: string | undefined): Promise<Copy> {
  const copy = await waitingCopy();
  await madeMember(copy);
  const over = open === undefined ? {} : { entered: [makeEntered({ id: 'quill-1' })] };
  holding(copy, NET, [heldAs(copy, makeOmar(), over)], open);
  givenDead(copy.browser, NET);
  return copy;
}

/** The status of a save of the name in the profile of whoever asks. */
async function named({ browser }: Copy, name: string): Promise<number> {
  return (await browser.ask(`${NET}/api/profile`, { method: 'PUT', body: { person: null, name } })).status;
}

test('every write of a page past its dead lone session is refused, whatever was open', async () => {
  const answered: unknown[] = [];
  for (const open of OPEN) {
    const copy = await danaEnded(open);
    const statuses = [await named(copy, 'First'), await named(copy, 'Second'), await named(copy, 'Third')];
    answered.push([statuses, loneNames(copy.browser, NET)]);
  }
  assert.deepEqual(answered, [
    [[401, 401, 401], LONE],
    [[401, 401, 401], LONE],
  ]);
});

test('the list or the invitations read in between open no write to the page', async () => {
  const answered: unknown[] = [];
  for (const open of OPEN) {
    const copy = await danaEnded(open);
    const list = await copy.browser.ask(`${NET}/api/workspaces`);
    const invitations = await copy.browser.ask(`${NET}/api/invitations`);
    const statuses = [list.status, invitations.status, await named(copy, 'First'), await named(copy, 'Second')];
    answered.push([statuses, loneNames(copy.browser, NET)]);
  }
  assert.deepEqual(answered, [
    [[200, 200, 401, 401], LONE],
    [[200, 200, 401, 401], LONE],
  ]);
});

test('signing out after the list is refused each time, and ends no other person’s session', async () => {
  const answered: unknown[] = [];
  for (const open of OPEN) {
    const { browser, identities } = await danaEnded(open);
    await browser.ask(`${NET}/api/workspaces`);
    const first = await browser.ask(`${NET}/api/sign-out`, { method: 'POST' });
    const second = await browser.ask(`${NET}/api/sign-out`, { method: 'POST' });
    answered.push([first.status, second.status, identities.ended]);
  }
  assert.deepEqual(answered, [
    [401, 401, []],
    [401, 401, []],
  ]);
});

test('once the page asks who is there the dead session is taken, and it writes as the person it was told', async () => {
  const answered: unknown[] = [];
  for (const open of OPEN) {
    const copy = await danaEnded(open);
    const before = await named(copy, 'First');
    const session = await copy.browser.ask(`${NET}/api/session`);
    const left = loneNames(copy.browser, NET);
    const after = await named(copy, 'Second');
    answered.push([before, said(session).person?.name, left, after, copy.identities.checked.at(-1)]);
  }
  const told = [401, 'Omar', [], 200, 'access-person-2'];
  assert.deepEqual(answered, [told, told]);
});

test('a page told nothing of who is there, the answer failing, is refused on', async () => {
  const copy = await danaEnded(undefined);
  copy.identities.live.delete('access-person-2');
  copy.identities.renew = (refresh) =>
    refresh === 'refresh-person-2' ? Promise.reject(new Error('Not now')) : Promise.resolve(null);
  const failed = await copy.browser.ask(`${NET}/api/session`);
  copy.identities.live.set('access-person-2', makeOmar());
  assert.deepEqual([failed.status, loneNames(copy.browser, NET), await named(copy, 'First')], [500, LONE, 401]);
});

test('an invitation made through a kept sign-in beside a dead lone session names the workspace’s address', async () => {
  const copy = await waitingCopy();
  holding(copy, NET, [heldAs(copy, makeSignedIn())], 'workspace-1');
  givenDead(copy.browser, NET);
  const body = { email: makeEmail('nora'), given: { role: 'member', access: {} }, name: 'Nora' };
  const sent = await copy.browser.ask(`${NET}/api/invitations`, { method: 'POST', body });
  const link = said(sent).link ?? '';
  assert.deepEqual([sent.status, link.slice(0, link.indexOf('#'))], [201, 'https://acme.vikha.acme.example/invite']);
});
