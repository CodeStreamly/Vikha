// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspaces an open page shows: read again as others change them, and whether the one open is the copy's last, as
 * its delete asks and tells (#464).
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EnteredWorkspaces, showAgain } from '../../../src/application/enteredWorkspaces.ts';
import type { WorkspaceRow } from '../../../src/application/workspaces.ts';
import { reporter } from '../../fixtures.ts';
import { fakeWorkspaceSource, makeTwoWorkspaceRows, makeWorkspaceRow } from '../../signingIn.ts';

void test('the workspaces read again show once taken up; another open at the server is seen before', async () => {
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

/** A page that shows these rows, read again as the server lists them now (an Error: not read); its draws and reports. */
async function shownOver(rows: readonly WorkspaceRow[] | null, now: readonly WorkspaceRow[] | Error) {
  const [entered, seen] = [new EnteredWorkspaces(fakeWorkspaceSource(now).source, rows), reporter()];
  let draws = 0;
  const redraw = (): void => {
    draws += 1;
  };
  await showAgain(entered, { reporter: seen, redraw });
  return { rows: entered.rows(), draws, reports: seen.reports };
}

void test('#464: read again, the workspaces are shown as they are now, one made meanwhile among them', async () => {
  const [alone, now] = [[makeWorkspaceRow({ last: true })], [makeWorkspaceRow({ last: false })]];
  assert.deepEqual(await shownOver(alone, now), { rows: now, draws: 1, reports: [] });
});

void test('#464: what is shown stays where the read fails, reported, or where another workspace is open by then', async () => {
  const alone = [makeWorkspaceRow({ last: true })];
  const elsewhere = [makeWorkspaceRow({ id: 'ws-2', last: false })];
  assert.deepEqual(
    [await shownOver(alone, new Error('HTTP 502')), await shownOver(alone, elsewhere)],
    [
      { rows: alone, draws: 0, reports: [['HTTP 502', { action: 'read the workspaces' }]] },
      { rows: alone, draws: 0, reports: [] },
    ],
  );
});

void test('#464: what the delete told of the workspace open is kept in its row alone, and nowhere without the rows', () => {
  const both = makeTwoWorkspaceRows();
  const [listed, unread] = [both, null].map((rows) => new EnteredWorkspaces(fakeWorkspaceSource().source, rows));
  listed?.keepLast(true);
  unread?.keepLast(true);
  assert.deepEqual([listed?.rows(), unread?.rows()], [[{ ...both[0], last: true }, both[1]], null]);
});
