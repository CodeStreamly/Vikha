// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Whose agent key the page is for (#417): the open workspace's, when the person owns it. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ownedWorkspace } from '../../../src/application/agentKey.ts';
import type { PageSession } from '../../../src/application/session.ts';
import { makeSignedInPerson, makeWorkspaceRow } from '../../signingIn.ts';

/** The session of a person with this role in the open workspace. */
function makeSession(role: 'owner' | 'member'): PageSession {
  return { person: makeSignedInPerson({ role }), ways: [], names: [] };
}

/** Two workspaces, the second of them open. */
const ROWS = [makeWorkspaceRow({ id: 'acme-1', current: false }), makeWorkspaceRow({ id: 'lumen-1', current: true })];

void test('the key is of the workspace open, wherever it stands among the rows', () => {
  assert.equal(ownedWorkspace(makeSession('owner'), ROWS), 'lumen-1');
});

void test('nobody but the owner has a key to manage, nor a person the server names no more', () => {
  const nobody = { ...makeSession('owner'), person: null };
  assert.deepEqual([ownedWorkspace(makeSession('member'), ROWS), ownedWorkspace(nobody, ROWS)], [null, null]);
});

void test('with none marked as open the only one is, and of several none is guessed', () => {
  const closed = ROWS.map((row) => ({ ...row, current: false }));
  const owner = makeSession('owner');
  assert.deepEqual(
    [ownedWorkspace(owner, closed.slice(0, 1)), ownedWorkspace(owner, closed), ownedWorkspace(owner, [])],
    ['acme-1', null, null],
  );
  assert.equal(ownedWorkspace(owner, null), null);
});
