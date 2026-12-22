// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Where problems go as every member's page holds it (#338): the owner's choice as read, nowhere while it is not known,
 * and the last one read kept when reading it again fails.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { WorkspaceProblems } from '@vikha/domain';
import { ProblemsKeeper } from '../../../src/application/problems.ts';
import { reporter } from '../../fixtures.ts';
import { fakeProblems } from '../../settingUp.ts';

void test('AC6: before the first read is in, problems go nowhere; after it, where the owner chose', async () => {
  const keeper = new ProblemsKeeper(fakeProblems({ to: 'link', link: 'https://forms.lumen.example' }));
  const before = keeper.shown();
  await keeper.open(reporter());
  assert.deepEqual([before, keeper.shown()], [{ to: 'off' }, { to: 'link', link: 'https://forms.lumen.example' }]);
});

void test('a first read that fails is reported and sends problems nowhere, never to GitHub, until one succeeds', async () => {
  const [reported, keeper] = [reporter(), new ProblemsKeeper(fakeProblems(new Error('HTTP 500'), { to: 'github' }))];
  await keeper.open(reported);
  const failed = keeper.shown();
  (await keeper.again())();
  assert.deepEqual([failed, keeper.shown()], [{ to: 'off' }, { to: 'github' }]);
  assert.deepEqual(reported.reports, [['HTTP 500', { action: 'read where problems go' }]]);
});

void test('AC6: each choice read again is shown once taken up, the first one again too', async () => {
  const choices: WorkspaceProblems[] = [{ to: 'github' }, { to: 'off' }, { to: 'github' }];
  const keeper = new ProblemsKeeper(fakeProblems(...choices));
  await keeper.open(reporter());
  const take = await keeper.again();
  const shown = [keeper.shown()];
  take();
  shown.push(keeper.shown());
  (await keeper.again())();
  shown.push(keeper.shown());
  assert.deepEqual(shown, [{ to: 'github' }, { to: 'off' }, { to: 'github' }]);
});

void test('a read again that fails is the caller’s to report, and the last choice read stays', async () => {
  const keeper = new ProblemsKeeper(fakeProblems({ to: 'github' }, new Error('HTTP 502')));
  await keeper.open(reporter());
  await assert.rejects(keeper.again(), /^Error: HTTP 502$/u);
  assert.deepEqual(keeper.shown(), { to: 'github' });
});
