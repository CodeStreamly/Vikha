// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the plan's service answers on a server that has drawn no plan yet, with a fake for every port: a record stays
 * where it was kept.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { PlanService } from '../../src/application/refresh.ts';
import { makePlanSources } from '../moneyServices.ts';
import { MemoryPayments } from '../support.ts';

test('before any plan is drawn a record stays under the project and the task it was kept under', () => {
  const plans = new PlanService(makePlanSources(new MemoryPayments()));
  const { project, key } = plans.calledNow();
  assert.deepEqual([project('site'), project(null), key('AC-1')], ['site', null, 'AC-1']);
});
