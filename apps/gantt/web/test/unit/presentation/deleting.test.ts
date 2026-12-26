// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace's delete in its settings over the plan (#464): whether it is the copy's last is asked as the delete is
 * opened, and answered as the server said it once it is deleted.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EnteredWorkspaces } from '../../../src/application/enteredWorkspaces.ts';
import { RequestRefusedError } from '../../../src/application/ports.ts';
import type { WorkspaceRow } from '../../../src/application/workspaces.ts';
import { ownerActsIn } from '../../../src/presentation/deleting.ts';
import { reporter } from '../../fixtures.ts';
import { fakeSession, fakeWorkspaceSource, makeWorkspaceRow } from '../../signingIn.ts';

/** The owner's acts over Acme, the copy's last as it was read; listed so now, its delete telling `last` or failing. */
function makeActs(now: WorkspaceRow[] | Error, deleted: boolean | Error = false) {
  const [steps, seen]: [string[], ReturnType<typeof reporter>] = [[], reporter()];
  const entered = new EnteredWorkspaces(fakeWorkspaceSource(now).source, [makeWorkspaceRow({ last: true })]);
  const acts = ownerActsIn(entered, {
    workspace: { remove: () => (deleted instanceof Error ? Promise.reject(deleted) : Promise.resolve(deleted)) },
    session: fakeSession({ person: null, ways: ['google'], names: [] }),
    reporter: seen,
    go: (url) => void steps.push(`go ${url}`),
    redraw: () => void steps.push('redraw'),
  });
  return { acts, steps, reports: seen.reports };
}

void test('#752: the ask answers whether the copy holds no other workspace now, and does nothing else', async () => {
  const { acts, steps, reports } = makeActs([makeWorkspaceRow({ last: false })]);
  assert.deepEqual([await acts.ask(), steps, reports], [{ last: false }, [], []]);
});

void test('#752: an ask that cannot be answered rejects as it failed, and is reported', async () => {
  const { acts, reports } = makeActs(new Error('HTTP 502'));
  await assert.rejects(acts.ask(), /^Error: HTTP 502$/u);
  assert.deepEqual(reports, [['HTTP 502', { action: "ask whether the workspace is the copy's last" }]]);
});

void test('#464: a delete answers whether it was the copy’s last as the server said, once the page leaves it', async () => {
  const { acts, steps } = makeActs(new Error('unused'), false);
  assert.deepEqual([await acts.remove({ id: 'ws-1', name: 'Acme' }), steps], [{ ok: true, last: false }, ['go /']]);
});

void test('a delete the server refuses is the ask’s to say, and the page stays', async () => {
  const { acts, steps, reports } = makeActs(new Error('unused'), new RequestRefusedError('Only the owner may'));
  await assert.rejects(acts.remove({ id: 'ws-1', name: 'Acme' }), /Only the owner may/u);
  assert.deepEqual([steps, reports], [[], []]);
});

void test('the owner’s acts draw the page again as they are told to', () => {
  const { acts, steps } = makeActs(new Error('unused'));
  acts.redraw();
  assert.deepEqual(steps, ['redraw']);
});
