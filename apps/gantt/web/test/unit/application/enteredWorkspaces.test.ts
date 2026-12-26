// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspaces an open page shows: read again as others change them, and whether the one open is the copy's last, as
 * its delete asks and tells (#464).
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EnteredWorkspaces } from '../../../src/application/enteredWorkspaces.ts';
import type { WorkspaceRow } from '../../../src/application/workspaces.ts';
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

/** Whether the workspace open is the copy's last, by these rows of the server, on a page that shows `shown`; or why it is not said. */
function lastBy(now: readonly WorkspaceRow[] | Error, shown: readonly WorkspaceRow[] | null): Promise<unknown> {
  const entered = new EnteredWorkspaces(fakeWorkspaceSource(now).source, shown);
  return entered.isLast().catch((error: unknown) => String(error));
}

void test('#464: whether the workspace open is the copy’s last is as the server lists it now, whatever the page shows', async () => {
  const alone = [makeWorkspaceRow({ last: true })];
  const beside = [makeWorkspaceRow({ id: 'ws-2', current: false, last: true }), makeWorkspaceRow({ last: false })];
  assert.deepEqual(
    [await lastBy(beside, alone), await lastBy(alone, beside), await lastBy(alone, null)],
    [false, true, true],
  );
  assert.equal(await lastBy([makeWorkspaceRow()], alone), false);
});

void test('#464: nothing is said of the copy when it cannot be read, or another workspace is open by then, or none', async () => {
  const shown = [makeWorkspaceRow({ last: true })];
  const other = 'Error: The workspace this page shows is not the one open';
  assert.deepEqual(
    [
      await lastBy(new Error('HTTP 502'), shown),
      await lastBy([makeWorkspaceRow({ id: 'ws-2', last: true })], shown),
      await lastBy([makeWorkspaceRow({ current: false })], null),
    ],
    ['Error: HTTP 502', other, other],
  );
});

void test('#752: asking whether it is the last changes nothing the page shows', async () => {
  const shown = [makeWorkspaceRow({ last: true })];
  const entered = new EnteredWorkspaces(fakeWorkspaceSource([makeWorkspaceRow({ last: false })]).source, shown);
  await entered.isLast();
  assert.equal(entered.rows(), shown);
});
