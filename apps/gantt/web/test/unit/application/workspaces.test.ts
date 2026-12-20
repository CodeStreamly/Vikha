// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace switcher's use cases (#245): the list read (a failure reported, the page going on without it), and a
 * switch or an add that reloads the page onto the workspace opened, or stays and reports when the server refuses.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addWorkspace, readWorkspaces, switchWorkspace } from '../../../src/application/workspaces.ts';
import { reporter } from '../../fixtures.ts';
import { fakeWorkspaceSource, makeTwoWorkspaceRows } from '../../signingIn.ts';

/** What a switch to ws-2 and an add of «New workspace» come to over a server answering so: each outcome, every step. */
async function changesOver(refusal: Error | null) {
  const { source, steps } = fakeWorkspaceSource([], refusal);
  const heard = reporter();
  const at = { source, reporter: heard, reload: () => steps.push('reload') };
  const outcomes = [await switchWorkspace(at, 'ws-2'), await addWorkspace(at, 'New workspace')];
  return { outcomes, steps, reports: heard.reports };
}

void test('AC1: the switcher lists what the server says; a list that cannot be read is reported, the page going on', async () => {
  const [heard, rows] = [reporter(), makeTwoWorkspaceRows()];
  const read = [
    await readWorkspaces(fakeWorkspaceSource(rows).source, heard),
    await readWorkspaces(fakeWorkspaceSource(new Error('HTTP 502')).source, heard),
  ];
  assert.deepEqual([read, heard.reports], [[rows, null], [['HTTP 502', { action: 'read the workspaces' }]]]);
});

void test('AC2 and AC4: a switch or an add is done at the server, then the page reloads onto the workspace opened', async () => {
  assert.deepEqual(await changesOver(null), {
    outcomes: [true, true],
    steps: ['open ws-2', 'reload', 'add New workspace', 'reload'],
    reports: [],
  });
});

void test('a switch or an add the server refuses is reported, and the page stays where it is', async () => {
  assert.deepEqual(await changesOver(new Error('Enter first')), {
    outcomes: [false, false],
    steps: ['open ws-2', 'add New workspace'],
    reports: [
      ['Enter first', { action: 'switch the workspace' }],
      ['Enter first', { action: 'add a workspace' }],
    ],
  });
});
