// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Whether a person who signed in chooses where to go (#388): when more than one workspace is theirs, or an invitation
 * waits for them.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { WorkspaceSwitcher } from '../../src/application/switcher.ts';
import { makeEmail } from '../factories.ts';
import { makeMembership, MemorySwitcherWorkspaces } from '../switching.ts';

/** The switcher over workspaces where Dana is in these. */
function switcherWith(ids: readonly string[]): WorkspaceSwitcher {
  return new WorkspaceSwitcher(
    new MemorySwitcherWorkspaces({ [makeEmail()]: ids.map((id) => makeMembership({ id })) }),
  );
}

test('AC1: a person in two workspaces chooses where to go; one in a single workspace, or in none, does not', async () => {
  const theirs = [['acme-1', 'lumen-1'], ['acme-1'], []];
  const choices = theirs.map((ids) => switcherWith(ids).shouldChoose(makeEmail(), false));
  assert.deepEqual(await Promise.all(choices), [true, false, false]);
});

test('AC3: a person whom an invitation waits for chooses, with one workspace of theirs or none', async () => {
  const choices = [['acme-1'], []].map((ids) => switcherWith(ids).shouldChoose(makeEmail(), true));
  assert.deepEqual(await Promise.all(choices), [true, true]);
});

test('AC1: a workspace the person is listed for but no longer active in gives them nothing to choose', async () => {
  const workspaces = new MemorySwitcherWorkspaces({ [makeEmail()]: [makeMembership({ id: 'acme-1' })] });
  workspaces.allOf = () => Promise.resolve(['acme-1', 'left-1']);
  assert.equal(await new WorkspaceSwitcher(workspaces).shouldChoose(makeEmail(), false), false);
});
