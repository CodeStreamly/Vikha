// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * An account whose place in its only workspace is no longer active, or not yet, over HTTP: it is in none, whatever the
 * team's cards say of it.
 *
 * @remarks
 * Omar has a card with his address on the team of Acme, the copy's first workspace, and a row there that is not active;
 * the copy is the one in memory of `test/waiting.ts`.
 */
import assert from 'node:assert/strict';
import { workspaceMember } from '@vikha/domain';
import { test } from 'vitest';
import { makeEmail } from '../factories.ts';
import { said } from '../hostBrowser.ts';
import { refusedStart, signInAt } from '../visiting.ts';
import { carded, heldAs, holding, makeOmar, NET, waitingCopy } from '../waiting.ts';

/** The copy with Omar's card on Acme's team and his row there in this state. */
async function copyWith(state: 'left' | 'invited'): Promise<Awaited<ReturnType<typeof waitingCopy>>> {
  const copy = await waitingCopy();
  await carded(copy, 'dev-2');
  const member = workspaceMember({ email: makeEmail('omar'), person: 'dev-2', role: 'member', state });
  await copy.named.first.members.keep('workspace-1', { member, by: makeEmail(), note: '' });
  return copy;
}

/** Where a sign-in in this copy ends, and the sessions the sign-in server was told to end. */
async function signedIn(
  copy: Awaited<ReturnType<typeof waitingCopy>>,
): Promise<readonly [string | null, readonly string[]]> {
  return [(await signInAt(copy.browser, NET)).to, copy.identities.ended];
}

test.each(['left', 'invited'] as const)('one whose place is «%s» is told they are in no workspace', async (state) => {
  const copy = await copyWith(state);
  holding(copy, NET, [heldAs(copy, makeOmar(), { entered: [] })]);
  const session = await copy.browser.ask(`${NET}/api/session`);
  assert.deepEqual([session.status, said(session).reason], [403, 'no-workspace']);
});

test.each(['left', 'invited'] as const)('one whose place is «%s» begins no session with a sign-in', async (state) => {
  assert.deepEqual(await signedIn(await copyWith(state)), [refusedStart(makeEmail('omar')), ['access-1']]);
});

test('one on the team with no place kept yet is in the workspace', async () => {
  const copy = await waitingCopy();
  await carded(copy, 'dev-2');
  const ends = await signedIn(copy);
  const session = await copy.browser.ask(`${NET}/api/session`);
  assert.deepEqual([ends, session.status], [['/', []], 200]);
});
