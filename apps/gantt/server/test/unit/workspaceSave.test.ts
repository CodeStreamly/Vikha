// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A save of the workspace's settings through the copy: kept with who and why, its parts made again over it so the
 * chart runs on the new time zone at once, the view showing what the copy runs on after it; refused whole when the
 * copy is empty or the environment sets a part.
 */
import assert from 'node:assert/strict';
import { ROLE_TEMPLATES } from '@vikha/domain';
import { test } from 'vitest';
import { workspaceView } from '../../src/application/workspaceView.ts';
import { makeEmail } from '../factories.ts';
import { openCopy, openKeptCopy } from '../copying.ts';
import { makeAutomation, makeWorkspaceChange } from '../workspaces.ts';

/** Why the save was made. */
function makeEntry(): { by: string; comment: string; summary: string } {
  return { by: makeEmail('nadia'), comment: 'Moved to Lumen', summary: 'Name: Acme → Lumen Works' };
}

test('a save is kept with who and why, and the parts are made again in the new time zone', async () => {
  const { copy, store } = await openKeptCopy();
  const told: string[] = [];
  copy.watch((parts) => Promise.resolve(void told.push(parts.zone)));
  await copy.change(makeWorkspaceChange({ token: 'token-2' }), makeEntry());
  assert.deepEqual(
    [store.kept?.name, store.log, copy.parts().zone, told],
    ['Lumen Works', [makeEntry()], 'Europe/Warsaw', ['Europe/Warsaw']],
  );
});

test('after a save the window reads what the copy now runs on, its AI and automations too', async () => {
  const { copy } = await openKeptCopy();
  const ai = { on: false, provider: 'anthropic' as const, sessions: 'own' as const };
  await copy.change(makeWorkspaceChange({ token: 'token-2', ai, automations: [makeAutomation()] }), makeEntry());
  const view = await workspaceView(copy, ROLE_TEMPLATES.owner);
  assert.deepEqual(
    [view?.name, view?.tracker.site, view?.calendar, view?.timezone, view?.ai, view?.automations],
    ['Lumen Works', 'https://lumen.example', 'time-off@lumen.example', 'Europe/Warsaw', ai, [makeAutomation()]],
  );
});

test('an empty copy refuses a save', async () => {
  const { copy } = await openCopy();
  await assert.rejects(copy.change(makeWorkspaceChange(), makeEntry()), {
    name: 'RefusedError',
    message: 'This copy holds no workspace',
  });
});

test('a save that changes what the environment sets keeps nothing and logs nothing', async () => {
  const { copy, store } = await openKeptCopy({}, { project: 'ACME' });
  await assert.rejects(copy.change(makeWorkspaceChange(), makeEntry()), { name: 'RefusedError' });
  assert.deepEqual([store.kept?.name, store.log], ['Acme', []]);
});
