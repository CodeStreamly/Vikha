// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The invitation's page and «Team and access» as the design system draws them: what a person reads, in their language. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { InvitationRefusedError, inviting } from '../../../src/application/invitation.ts';
import { readingOf } from '../../../src/application/rolesKept.ts';
import type { PageSession } from '../../../src/application/session.ts';
import { mountInvitation } from '../../../src/presentation/invitation.ts';
import { makeDrawnPage, openDesignSystem } from '../../designSystem.ts';
import { makeEmail, reporter } from '../../fixtures.ts';
import { fakeInvitations, makeAsked } from '../../inviting.ts';
import { makeAddress } from '../../mounting.ts';
import { makeSignedInPerson, makeWorkspaceRow } from '../../signingIn.ts';

const vikha = await openDesignSystem();

/** The person of this name signed in with their account, in Acme. */
function makeSession(name: string): PageSession {
  return { person: makeSignedInPerson({ name, email: makeEmail(name.toLowerCase()) }), ways: ['google'], names: [] };
}

/** What this person, who reads in this language, reads on the link's page, the server refusing it as `why` says. */
async function readBy(session: PageSession, lang: string, why: string | null = null): Promise<string[]> {
  const { window, words } = makeDrawnPage(vikha, lang);
  const refusal = why === null ? {} : { read: new InvitationRefusedError('The server’s own sentence', why) };
  const { location, history } = makeAddress([], { pathname: '/invite', search: '' });
  const source = { list: () => Promise.resolve([makeWorkspaceRow({ name: 'Lumen Works' })]) };
  const deps = { server: fakeInvitations(refusal).server, reporter: reporter(), source };
  await mountInvitation({ ...window, location, history, addEventListener: () => undefined }, session, deps);
  return words();
}

void test('AC1, AC2: Omar reads where he is invited, as whom, by whom and with which account, and may take another', async () => {
  const [title = '', invited = '', account = '', ...buttons] = await readBy(makeSession('Omar'), 'en');
  assert.match(title, /Acme/u);
  assert.match(invited, /Dana.+Acme/u);
  assert.match(account, /Omar · omar@acme\.example/u);
  assert.equal(buttons.length, 2);
});

/** Each reason a link lets nobody in that another account would not mend. */
const OVER = ['used', 'withdrawn', 'expired', 'unknown'];

for (const why of OVER) {
  void test(`AC3, AC4: a link refused as ${why} says so in the person’s language, and leads back to their workspace`, async () => {
    const en = await readBy(makeSession('Omar'), 'en', why);
    const [ru, uk] = [await readBy(makeSession('Omar'), 'ru', why), await readBy(makeSession('Omar'), 'uk', why)];
    assert.match(en.at(-1) ?? '', /Lumen Works/u);
    assert.equal(new Set([en, ru, uk].map(([said]) => said)).size, 3);
    assert.doesNotMatch(JSON.stringify([en, ru, uk]), /own sentence/u);
  });
}

void test('#689: each word the server has for a sign-in that let nobody in is one the design system says in its own', async () => {
  const { SIGNIN_ERRORS } = await openDesignSystem();
  const words = ['cancelled', 'expired', 'AccessDenied', 'not-a-member', 'no-workspace'] as const;
  assert.deepEqual(
    words.filter((word) => !SIGNIN_ERRORS.includes(word)),
    [],
  );
});

void test('AC3: each word the server says for a refusal has a title of its own, and none of them is that of a word unknown here', async () => {
  const kinds = [...OVER, 'otherAddress', 'unproven', 'a word of a later version'];
  const read = await Promise.all(kinds.map((why) => readBy(makeSession('Omar'), 'en', why)));
  assert.equal(new Set(read.map(([title]) => title)).size, 7);
});

void test('AC3: a person signed in with another address is told so, with the way to the right one first', async () => {
  const [title, lead, ...buttons] = await readBy(makeSession('Dana'), 'en');
  assert.equal(title, 'The invitation is for another address');
  assert.match(lead ?? '', /signed in as Dana · dana@acme\.example/u);
  assert.deepEqual(buttons, ['Use another account', 'Open “Lumen Works”']);
});

void test('AC5: only an address that reads as one is sent an invitation', () => {
  const team = { members: [], people: [], today: '2026-12-03' };
  const read = vikha.GanttInvite.read(`Omar, ${makeEmail('omar')}`, [], team);
  assert.deepEqual(vikha.GanttInvite.ready(read), [makeEmail('omar')]);
});

void test('AC6: the same address invited twice is one person in «Team and access», with the last link', async () => {
  const ports = { server: fakeInvitations().server, reporter: reporter(), roles: readingOf(vikha.GanttRoles) };
  const { onInvite } = inviting(ports, '2026-12-03');
  const emails = [makeEmail('omar')];
  const [first, again] = [
    await onInvite(makeAsked(emails), { by: 'dev-1' }),
    await onInvite(makeAsked(emails), { by: 'dev-1' }),
  ];
  const team = { members: first, people: [], today: '2026-12-03' };
  assert.deepEqual(vikha.GanttInvite.joined(first, again, team), again);
});
