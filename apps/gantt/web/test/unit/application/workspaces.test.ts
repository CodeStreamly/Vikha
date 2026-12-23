// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace switcher's use cases (#245): the list read (a failure reported, the page going on without it), and a
 * switch or an add that reloads the page onto the workspace opened, or stays and reports when the server refuses.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  addWorkspace,
  EnteredWorkspaces,
  readWorkspaces,
  switchWorkspace,
} from '../../../src/application/workspaces.ts';
import { reporter } from '../../fixtures.ts';
import { fakeWorkspaceSource, makeTwoWorkspaceRows, makeWorkspaceRow } from '../../signingIn.ts';

/**
 * A switcher over a server answering so (null: done), each workspace at this address (null: none), its steps, the page's
 * reloads and goings among them, and its reports.
 */
function makeSwitching(refusal: Error | null, url: string | null = null) {
  const { source, steps } = fakeWorkspaceSource([], refusal, url);
  const heard = reporter();
  return {
    at: {
      source,
      reporter: heard,
      reload: () => steps.push('reload'),
      go: (to: string) => steps.push(`go ${to}`),
    },
    steps,
    reports: heard.reports,
  };
}

void test('AC1: the switcher lists what the server says; a list that cannot be read is reported, the page going on', async () => {
  const [heard, rows] = [reporter(), makeTwoWorkspaceRows()];
  const read = [
    await readWorkspaces(fakeWorkspaceSource(rows).source, heard),
    await readWorkspaces(fakeWorkspaceSource(new Error('HTTP 502')).source, heard),
  ];
  assert.deepEqual([read, heard.reports], [[rows, null], [['HTTP 502', { action: 'read the workspaces' }]]]);
});

void test('AC2 and #358: a switch reloads the page where it is; an add opens the new workspace from its start, no window kept', async () => {
  const { at, steps, reports } = makeSwitching(null);
  const didReload = await switchWorkspace(at, 'ws-2');
  await addWorkspace(at, 'Lumen Works');
  assert.deepEqual([didReload, steps, reports], [true, ['open ws-2', 'reload', 'add Lumen Works', 'go /'], []]);
});

void test('#385 AC2: where workspaces have addresses, a switch and an add go to the one opened, and reload nothing', async () => {
  const { at, steps } = makeSwitching(null, 'https://lumen.vikha.local');
  const isOpened = await switchWorkspace(at, 'ws-2');
  await addWorkspace(at, 'Lumen Works');
  const gone = 'go https://lumen.vikha.local';
  assert.deepEqual([isOpened, steps], [true, ['open ws-2', gone, 'add Lumen Works', gone]]);
});

void test('a switch the server refuses is reported, and the page stays where it is', async () => {
  const { at, steps, reports } = makeSwitching(new Error('Enter first'));
  const didReload = await switchWorkspace(at, 'ws-2');
  assert.deepEqual(
    [didReload, steps, reports],
    [false, ['open ws-2'], [['Enter first', { action: 'switch the workspace' }]]],
  );
});

void test('#358: an add the server refuses rejects with its reason and is reported, and the page stays', async () => {
  const { at, steps, reports } = makeSwitching(new Error('Enter first'));
  await assert.rejects(addWorkspace(at, 'Lumen Works'), /^Error: Enter first$/u);
  assert.deepEqual([steps, reports], [['add Lumen Works'], [['Enter first', { action: 'add a workspace' }]]]);
});

void test('the workspaces read again are shown once taken up; another one open at the server is seen before that', async () => {
  const [rows, renamed] = [makeTwoWorkspaceRows(), makeWorkspaceRow({ name: 'Acme Studio' })];
  const entered = new EnteredWorkspaces(fakeWorkspaceSource([renamed]).source, rows);
  const again = await entered.again();
  const before = entered.rows();
  again.take();
  const elsewhere = new EnteredWorkspaces(fakeWorkspaceSource(rows).source, [makeWorkspaceRow({ id: 'ws-2' })]);
  assert.deepEqual([again.isElsewhere, before, entered.rows()], [false, rows, [renamed]]);
  assert.equal((await elsewhere.again()).isElsewhere, true);
});

void test('a page opened without the workspaces asks for none again and stays where it is', async () => {
  const entered = new EnteredWorkspaces(fakeWorkspaceSource(new Error('unused')).source, null);
  const again = await entered.again();
  again.take();
  assert.deepEqual([again.isElsewhere, entered.rows()], [false, null]);
});
