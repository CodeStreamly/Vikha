// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace switcher's use cases (#245): the list read (a failure reported, the page going on without it), and a
 * switch or an add that loads the page onto the workspace opened, or stays and reports when the server refuses; whether
 * a new workspace's address is free (#386); whether the person picks one first, and a pick (#388).
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  addWorkspace,
  AddressTakenError,
  askAddress,
  EnteredWorkspaces,
  mustPick,
  ownIn,
  pickWorkspace,
  readWorkspaces,
  switchWorkspace,
} from '../../../src/application/workspaces.ts';
import { reporter } from '../../fixtures.ts';
import { makeWaitingInvitation } from '../../inviting.ts';
import { fakeWorkspaceSource, makeAskedWorkspace, makeTwoWorkspaceRows, makeWorkspaceRow } from '../../signingIn.ts';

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
  await addWorkspace(at, makeAskedWorkspace());
  assert.deepEqual(
    [didReload, steps, reports],
    [true, ['open ws-2', 'reload', 'add Lumen Works at lumen-works, empty', 'go /'], []],
  );
});

void test('#385 AC2: where workspaces have addresses, a switch and an add go to the one opened, and reload nothing', async () => {
  const { at, steps } = makeSwitching(null, 'https://lumen.vikha.local');
  const isOpened = await switchWorkspace(at, 'ws-2');
  await addWorkspace(at, makeAskedWorkspace());
  const gone = 'go https://lumen.vikha.local';
  assert.deepEqual([isOpened, steps], [true, ['open ws-2', gone, 'add Lumen Works at lumen-works, empty', gone]]);
});

void test('#388 AC1: a person picks first when several workspaces are theirs and none is open, and only then', () => {
  const none = makeTwoWorkspaceRows().map((row) => ({ ...row, current: false }));
  assert.deepEqual(
    [none, makeTwoWorkspaceRows(), none.slice(0, 1), [], null].map((rows) => mustPick(rows, [])),
    [true, false, false, false, false],
  );
});

void test('#388 AC3: with an invitation waiting one workspace or none is enough to pick, unless one is open', () => {
  const none = makeTwoWorkspaceRows().map((row) => ({ ...row, current: false }));
  assert.deepEqual(
    [none, none.slice(0, 1), [], makeTwoWorkspaceRows(), null].map((rows) => mustPick(rows, [makeWaitingInvitation()])),
    [true, true, true, false, false],
  );
});

void test('#388 AC2: a workspace picked opens at the server, then at its address, or from the start where it has none', async () => {
  const [placed, plain] = [makeSwitching(null, 'https://lumen.vikha.local'), makeSwitching(null)];
  await pickWorkspace(placed.at, 'ws-2');
  await pickWorkspace(plain.at, 'ws-2');
  assert.deepEqual(
    [placed.steps, plain.steps, placed.reports],
    [['open ws-2', 'go https://lumen.vikha.local'], ['open ws-2', 'go /'], []],
  );
});

void test('#388 AC2: a pick the server refuses rejects with its reason and is reported, and the page stays', async () => {
  const { at, steps, reports } = makeSwitching(new Error('Enter first'));
  await assert.rejects(pickWorkspace(at, 'ws-2'), /^Error: Enter first$/u);
  assert.deepEqual([steps, reports], [['open ws-2'], [['Enter first', { action: 'open the workspace picked' }]]]);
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
  await assert.rejects(addWorkspace(at, makeAskedWorkspace()), /^Error: Enter first$/u);
  assert.deepEqual(
    [steps, reports],
    [['add Lumen Works at lumen-works, empty'], [['Enter first', { action: 'add a workspace' }]]],
  );
});

void test('#386 AC2: an address taken meanwhile rejects naming its field, no fault to report, and the page stays', async () => {
  const taken = new AddressTakenError('Choose another');
  const { at, steps, reports } = makeSwitching(taken);
  await assert.rejects(addWorkspace(at, makeAskedWorkspace()), taken);
  assert.deepEqual([taken.field, steps, reports], ['address', ['add Lumen Works at lumen-works, empty'], []]);
});

void test('#386 AC2: an address is said free or not as the server says; a question that fails is reported and rejects', async () => {
  const [answering, failing] = [makeSwitching(null), makeSwitching(new Error('HTTP 502'))];
  const said = [await askAddress(answering.at, 'lumen-works'), await askAddress(answering.at, 'acme')];
  await assert.rejects(askAddress(failing.at, 'acme'), /^Error: HTTP 502$/u);
  assert.deepEqual(
    [said, answering.reports, failing.reports],
    [[{ ok: true }, { ok: false }], [], [['HTTP 502', { action: 'ask whether an address is free' }]]],
  );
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

void test('#461 AC4: the workspace to go back to is the one open, else one with an address, never one signed out of', () => {
  const away = { current: false, url: 'https://quillbrook.vikha.local' };
  const quillbrook = makeWorkspaceRow({ name: 'Quillbrook', ...away });
  const lists = [
    [quillbrook, makeWorkspaceRow()],
    [makeWorkspaceRow({ expired: true }), makeWorkspaceRow({ current: false }), quillbrook],
    [makeWorkspaceRow({ expired: true, ...away })],
    null,
  ];
  assert.deepEqual(
    lists.map((rows) => ownIn(rows)?.name),
    ['Acme', 'Quillbrook', undefined, undefined],
  );
});
