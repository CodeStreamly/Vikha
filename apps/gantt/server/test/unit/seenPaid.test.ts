// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Whether a project is paid, told to one who is sent no payment to read it from: the word alone, never the payment. */
import assert from 'node:assert/strict';
import { ROLE_TEMPLATES, type Access, type GanttPlan } from '@vikha/domain';
import { test } from 'vitest';
import { planSeen } from '../../src/domain/seen.ts';
import { makeEmptyPlan, makePlanPayment, makeViewer } from '../planning.ts';

/** Every project, and no money. */
const NO_MONEY: Access = ROLE_TEMPLATES.member;

/** A site the client pays for and an app nobody does. */
function makePaidPlan(): GanttPlan {
  const projects = ['site', 'app'].map((id) => ({ id, name: id, priority: 1, team: [] }));
  return makeEmptyPlan({ projects, payments: [makePlanPayment({ project: 'site' })] });
}

/** Each project with whether it is said to be paid, and the payments sent, for one with this access. */
function toldTo(access: Access): unknown[] {
  const { projects, payments } = planSeen(makePaidPlan(), makeViewer(access));
  return [projects.map(({ id, paid }) => [id, paid]), payments?.map(({ id }) => id)];
}

test('without the money area each project says whether it is paid, and no payment is sent', () => {
  const site: Access = { ...NO_MONEY, projects: ['site'] };
  const app: Access = { ...NO_MONEY, projects: ['app'] };
  assert.deepEqual(
    [NO_MONEY, site, app].map((access) => toldTo(access)),
    [
      [
        [
          ['site', true],
          ['app', false],
        ],
        undefined,
      ],
      [[['site', true]], undefined],
      [[['app', false]], undefined],
    ],
  );
});

test('with the money area to view the payments say it themselves, and a project carries no word of it', () => {
  const access: Access = { ...NO_MONEY, areas: { ...NO_MONEY.areas, money: 'view' } };
  assert.deepEqual(toldTo(access), [
    [
      ['site', undefined],
      ['app', undefined],
    ],
    ['P-1'],
  ]);
});

test('a plan that carries no payments yet says no project is paid', () => {
  const plan = makePaidPlan();
  delete plan.payments;
  const { projects } = planSeen(plan, makeViewer(NO_MONEY));
  assert.deepEqual(
    projects.map(({ id, paid }) => [id, paid]),
    [
      ['site', false],
      ['app', false],
    ],
  );
});
