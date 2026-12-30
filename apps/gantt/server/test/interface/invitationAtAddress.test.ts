// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * An invitation where workspaces have addresses: its link opens at the workspace's own address, wherever it was made,
 * and lets its person join there though they are not in the workspace yet.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { SignInService } from '../../src/application/signIn.ts';
import type { SignedIn } from '../../src/application/signInPorts.ts';
import { signInLine } from '../../src/interface/signInCookies.ts';
import { slotFor } from '../../src/interface/signIns.ts';
import { CountingSecrets } from '../access.ts';
import { makeEmail } from '../factories.ts';
import { ACME, HOME, hostBrowser, openAt, QUILLBROOK, said, type HostBrowser } from '../hostBrowser.ts';
import { makeInvitee, makeInviting } from '../inviting.ts';
import { makeSession, makeSignedIn, MemoryIdentities } from '../signingIn.ts';
import { makeMembership } from '../switching.ts';

/** Dana's and a member's place in Acme. */
const IN_ACME = makeMembership({ id: 'workspace-1' });

/** Omar as Google knows him. */
const OMAR = makeSignedIn({ id: 'person-2', email: makeEmail('omar'), name: 'Omar' });

/** Where Omar is before he signs in: in no workspace of the copy, in Acme, or in Acme and Quillbrook. */
const OMAR_IN = {
  elsewhere: [],
  Acme: [IN_ACME],
  both: [IN_ACME, makeMembership({ id: 'quill-1', name: 'Quillbrook', address: 'quillbrook' })],
} as const;

/** A browser on Dana's copy, Omar signing in with `code-1`, and inviting into the copy's Acme. */
async function makeInvitingBrowser(omarIn: keyof typeof OMAR_IN) {
  const { memory, team, invitations } = await makeInviting();
  const identities = new MemoryIdentities(OMAR);
  const signIn = new SignInService(identities, new CountingSecrets(), memory.door);
  const others = { [makeEmail()]: [IN_ACME], [makeEmail('omar')]: OMAR_IN[omarIn] };
  const browser = await hostBrowser({ signIn, workspace: memory.copy, team, invitations }, { others });
  return { browser, identities, invitations, memory };
}

/** The browser signed in as this person at the copy's own address. */
async function enter(browser: HostBrowser, identities: MemoryIdentities, person: SignedIn): Promise<void> {
  const access = `access-${person.id}`;
  identities.live.set(access, person);
  const way = { kind: 'account', session: makeSession({ access }), email: person.email } as const;
  browser.keep('vikha.local', [signInLine({ slot: slotFor('account', person.id), at: 0, way, entered: [] })]);
  await browser.ask(`${HOME}/api/workspaces`);
}

/**
 * A browser where the invitation's link was opened at this address and Omar, already in Acme or in Acme and
 * Quillbrook, signed in from it.
 */
async function signedInFrom(origin: string, omarIn: 'Acme' | 'both' = 'Acme') {
  const { browser, invitations } = await makeInvitingBrowser(omarIn);
  const { token } = await invitations.invite(makeSignedIn(), makeInvitee());
  await browser.ask(`${origin}/api/invitations/read`, { method: 'POST', body: { token } });
  await browser.ask(`${origin}/auth/start/google?page=/invite`);
  const { to } = await browser.ask(`${origin}/auth/back?code=code-1&state=secret-2`);
  return { browser, to };
}

test('AC1: the link opens at the workspace’s address, made there or at the copy’s own', async () => {
  const { browser, identities } = await makeInvitingBrowser('elsewhere');
  await enter(browser, identities, makeSignedIn());
  const links: unknown[] = [];
  for (const origin of [HOME, ACME]) {
    const answer = await browser.ask(`${origin}/api/invitations`, { method: 'POST', body: makeInvitee() });
    links.push(said(answer).link);
  }
  assert.deepEqual(links, [`${ACME}/invite#secret-1`, `${ACME}/invite#secret-2`]);
});

test('AC3: somebody signed in who is only in another workspace joins at the address the link opens', async () => {
  const { browser, identities, invitations, memory } = await makeInvitingBrowser('elsewhere');
  memory.belonging.theirs.set(makeEmail('omar'), ['workspace-of-his']);
  const { token } = await invitations.invite(makeSignedIn(), makeInvitee());
  await enter(browser, identities, OMAR);
  const read = await browser.ask(`${ACME}/api/invitations/read`, { method: 'POST', body: { token } });
  const joined = await browser.ask(`${ACME}/api/invitations/accept`, { method: 'POST' });
  assert.deepEqual(
    [read.status, joined.status, joined.body],
    [200, 200, { workspace: { id: 'workspace-1', name: 'Acme' } }],
  );
});

test('#388 AC1: joining by an invitation keeps the day the person came into its workspace', async () => {
  const { browser, identities, invitations, memory } = await makeInvitingBrowser('Acme');
  memory.belonging.theirs.set(makeEmail('omar'), ['workspace-1']);
  const { token } = await invitations.invite(makeSignedIn(), makeInvitee());
  await enter(browser, identities, OMAR);
  await browser.ask(`${ACME}/api/invitations/read`, { method: 'POST', body: { token } });
  const before = said(await browser.ask(`${HOME}/api/workspaces`)).workspaces.map((row) => row.lastIn);
  await browser.ask(`${ACME}/api/invitations/accept`, { method: 'POST' });
  const after = said(await browser.ask(`${HOME}/api/workspaces`)).workspaces.map((row) => row.lastIn);
  assert.deepEqual([before, after], [[null], ['2026-12-07']]);
});

test('AC3: signing in from the link opened at the address ends on the first visit to that workspace', async () => {
  const { browser, to } = await signedInFrom(ACME);
  assert.deepEqual([to, await openAt(browser, ACME)], ['/?new=person', 'Acme']);
});

test('#388: who signs in from the link at the copy’s own address has its workspace opened, however many are theirs', async () => {
  const { browser, to } = await signedInFrom(HOME, 'both');
  assert.deepEqual([to, await openAt(browser, HOME)], ['/?new=person', 'Acme']);
});

test('AC3: signing in from the link opened at another workspace’s address enters the one the invitation is for', async () => {
  const { browser } = await signedInFrom(QUILLBROOK);
  const [line = ''] = browser.set.filter((one) => one.startsWith('vikha_on_'));
  const kept = Buffer.from(line.slice(line.indexOf('=') + 1, line.indexOf(';')), 'base64url').toString();
  assert.partialDeepStrictEqual(JSON.parse(kept), { entered: [{ id: 'workspace-1', name: 'Acme' }] });
});

test('AC6: a person refused as the invitation is for another address is set no cookie, so the link waits for its own', async () => {
  const { browser, identities, invitations } = await makeInvitingBrowser('elsewhere');
  const { token } = await invitations.invite(makeSignedIn(), makeInvitee());
  await enter(browser, identities, makeSignedIn());
  await browser.ask(`${HOME}/api/invitations/read`, { method: 'POST', body: { token } });
  const before = browser.set.length;
  const { status } = await browser.ask(`${HOME}/api/invitations/accept`, { method: 'POST' });
  assert.deepEqual([status, browser.set.slice(before)], [403, []]);
});

test('a sign-in from the link that the provider does not finish ends on the invitation’s page with why alone', async () => {
  const { browser, invitations } = await makeInvitingBrowser('elsewhere');
  const { token } = await invitations.invite(makeSignedIn(), makeInvitee());
  await browser.ask(`${HOME}/api/invitations/read`, { method: 'POST', body: { token } });
  await browser.ask(`${HOME}/auth/start/google?page=/invite`);
  const { to } = await browser.ask(`${HOME}/auth/back?code=code-9&state=secret-2`);
  assert.equal(to, '/invite?signIn=The%20code%20is%20not%20valid');
});
