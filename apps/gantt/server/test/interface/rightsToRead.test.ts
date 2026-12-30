// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Each right to see something, on the page and by an agent: what one is sent whose role has that right alone, and what
 * one is not whose role has every other act.
 *
 * @remarks
 * Dana's role is every row's, over a plan with one record of every kind.
 */
import assert from 'node:assert/strict';
import type { RoleKind } from '@vikha/domain';
import { test } from 'vitest';
import { EVERYTHING, type Tick } from '../oneRight.ts';
import { openTo } from '../openKinds.ts';

/** Every record there is, and every path and tool that answers one who may do everything. */
const EVERY_RECORD = 'task, payment, procurement, card, agreement, whose hours, away, why away, former names';
const EVERY_ANSWER = '/api/members, /api/workspace, /api/rates, read_payments, read_costs, read_rate';

/** The records that tell of money. */
const MONEY = 'payment, procurement, agreement';

/** Every act of every kind but these kinds. */
function everyActBut(...kinds: readonly RoleKind[]): Tick[] {
  return EVERYTHING.filter((tick) => !kinds.some((kind) => tick.startsWith(`${kind}.`)));
}

test.each<[string, readonly Tick[], string, string]>([
  ['the plan', ['plan.see'], 'task', ''],
  ['the tasks', ['tasks.see'], 'task', ''],
  ['the payments', ['payments.see'], 'payment', '/api/rates, read_payments, read_rate'],
  ['the costs', ['costs.see'], 'procurement', '/api/rates, read_costs, read_rate'],
  ['the contracts', ['contracts.see'], '', '/api/rates, read_rate'],
  ['the people', ['people.see'], 'card', '/api/members'],
  [
    'the people and contracts',
    ['people.see', 'contracts.see'],
    'card, agreement',
    '/api/members, /api/rates, read_rate',
  ],
  ['the load', ['load.see'], 'away', ''],
  ['the load and the plan', ['load.see', 'plan.see'], 'task, whose hours, away', ''],
  ['the time off', ['timeOff.see'], 'away', ''],
  ['the settings', ['settings.see'], 'former names', '/api/members, /api/workspace'],
  ['the roles', ['roles.see'], '', '/api/members'],
])('one who may see %s alone is sent just that, on the page and by an agent', async (_what, ticks, open, answering) => {
  assert.deepEqual(await openTo(ticks), [open, open, answering]);
});

test('one who may enter or take back time off is told the days alone, one who may change or decide it why too', async () => {
  const told: (readonly string[])[] = [];
  for (const act of ['create', 'delete', 'change', 'decide'] as const) told.push(await openTo([`timeOff.${act}`]));
  const [days, why] = [
    ['away', 'away', ''],
    ['away, why away', 'away, why away', ''],
  ];
  assert.deepEqual(told, [days, days, why, why]);
});

test('each other kind opens no record of these: a role with all of them is sent the members alone', async () => {
  const others = everyActBut(
    'plan',
    'tasks',
    'payments',
    'costs',
    'contracts',
    'people',
    'load',
    'timeOff',
    'settings',
  );
  assert.deepEqual(await openTo(others), ['', '', '/api/members']);
});

test.each<[string, readonly RoleKind[], string, string]>([
  ['the plan and the tasks', ['plan', 'tasks'], 'task', ''],
  ['the plan, the tasks and the costs', ['plan', 'tasks', 'costs'], 'task, whose hours, procurement', 'read_costs'],
  ['the payments', ['payments'], 'payment', 'read_payments'],
  ['the costs', ['costs'], 'procurement', 'read_costs'],
  ['the contracts', ['contracts'], 'agreement', ''],
  ['the people', ['people'], 'card, agreement', ''],
  [
    'the people, the roles and the settings',
    ['people', 'roles', 'settings'],
    'card, agreement',
    '/api/members, /api/workspace',
  ],
  ['the load', ['load'], 'whose hours', ''],
  ['the time off', ['timeOff'], 'why away', ''],
  ['the settings', ['settings'], '', '/api/workspace'],
  ['the plan and the settings', ['plan', 'settings'], 'former names', '/api/workspace'],
  ['any money', ['payments', 'costs', 'contracts'], MONEY, '/api/rates, read_payments, read_costs, read_rate'],
])('one who may do everything but see %s is sent all but that', async (_what, kinds, shut, silent) => {
  const without = (whole: string, part: string): string =>
    whole
      .split(', ')
      .filter((one) => !part.split(', ').includes(one))
      .join(', ');
  const open = without(EVERY_RECORD, shut);
  assert.deepEqual(await openTo(everyActBut(...kinds)), [open, open, without(EVERY_ANSWER, silent)]);
});
