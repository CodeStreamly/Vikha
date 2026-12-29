// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Where a person's problems go (#324, AC6): kept in the workspace's settings by a save, logged with who and why, served
 * with the settings, GitHub until chosen; the demo gets its choice through the same use case, as its owner.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { workspaceView } from '../../src/application/workspaceView.ts';
import { changedWorkspace } from '../../src/domain/workspaceChange.ts';
import { makeEmail } from '../factories.ts';
import { makeKeptWorkspace, makeNewcomer, openCopy, openKeptCopy } from '../copying.ts';
import { makeWorkspaceChange, makeWorkspaceSettings, makeSaver } from '../workspaces.ts';
import { OWNERS_RIGHTS } from '../../src/domain/rights.ts';

/** Why the save was made, by Nadia. */
function makeEntry(): { by: string; comment: string; summary: string } {
  return { by: makeEmail('nadia'), comment: '', summary: 'Where problems go: Your admin’s e-mail' };
}

/** The copy's owner, asking on a copy without sign-in. */
const OWNER = { rights: OWNERS_RIGHTS, email: null };

test('AC6: a save sets where problems go in the workspace’s settings, and keeps the rest of them as sent', () => {
  const problems = { to: 'link', link: 'https://forms.lumen.example/bugs' } as const;
  const next = changedWorkspace(makeKeptWorkspace(), makeWorkspaceChange({ token: 'token-2', problems }), {});
  assert.deepEqual([next.settings.problems, next.name], [problems, 'Lumen Works']);
});

test('AC6: a save of an admin’s e-mail is kept with who and why, and the settings then serve it', async () => {
  const draft = { settings: makeWorkspaceSettings({ owner: makeEmail('nadia') }) };
  const { copy, store } = await openKeptCopy(draft);
  const problems = { to: 'email', email: makeEmail('help') } as const;
  await copy.change(makeWorkspaceChange({ token: 'token-2', problems }), makeEntry(), makeSaver());
  const view = await workspaceView(copy, OWNER);
  assert.deepEqual([store.kept?.settings.problems, store.log, view?.problems], [problems, [makeEntry()], problems]);
});

test('AC6: a workspace whose owner never chose sends problems to Vikha’s developers on GitHub', async () => {
  const view = await workspaceView((await openKeptCopy()).copy, OWNER);
  assert.deepEqual(view?.problems, { to: 'github' });
});

test('AC6: the demo’s problems go to Vikha’s developers, set through the settings’ use case as its owner, logged', async () => {
  const { copy, store } = await openCopy();
  await copy.welcome(makeNewcomer());
  assert.deepEqual(
    [store.kept?.settings.problems, store.log.at(-1)],
    [
      { to: 'github' },
      {
        by: makeNewcomer().email,
        comment: 'Set up with the demo',
        summary: 'Where problems go: Vikha’s developers on GitHub',
      },
    ],
  );
});
