// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The factories of `test/exporting.ts`: their defaults written out, and a fresh object on every call. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { planSeen } from '../../src/domain/seen.ts';
import { makeMovedFrom, makeTwoProjectPlan, makeUnplaced, makeWorkspaceView } from '../exporting.ts';
import { makeViewer } from '../planning.ts';
import { ROLE_TEMPLATES } from '../setAreas.ts';

test('the settings are Acme’s with a token set, and an override changes only its field', () => {
  const { name, timezone, team, fixed } = makeWorkspaceView();
  assert.deepEqual(
    [name, timezone, team.map(({ id }) => id), fixed, makeWorkspaceView({ name: 'Lumen Works' }).name],
    ['Acme', 'Europe/Kyiv', ['dev-1', 'pm-1'], [], 'Lumen Works'],
  );
  assert.notEqual(makeWorkspaceView(), makeWorkspaceView());
});

test('the receivable is of no project, and the line of a history names the project it was moved from', () => {
  assert.deepEqual(makeUnplaced(), {
    ...{ id: 'P-7', label: 'Acme', reason: 'noProject', title: 'Lost', amount: 5, currency: 'USD' },
    ...{ dueByContract: null, received: [] },
  });
  assert.equal(makeMovedFrom('app').before?.project, 'app');
});

test('the plan of two projects is seen whole by its owner', () => {
  const plan = makeTwoProjectPlan();
  assert.deepEqual(planSeen(plan, makeViewer(ROLE_TEMPLATES.owner)).items, plan.items);
  assert.notEqual(plan, makeTwoProjectPlan());
});
