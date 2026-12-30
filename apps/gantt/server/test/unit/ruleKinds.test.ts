// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The kind of data each problem is of, who is told of it, and which tasks somebody is sent whole. */
import assert from 'node:assert/strict';
import { PROBLEM_RULES, type RoleRows } from '@vikha/domain';
import { test } from 'vitest';
import { isEverythingSeen, isRuleSeen, kindOfRule } from '../../src/domain/ruleKinds.ts';
import { isEveryTaskWhole, isItemWhole, type Placed } from '../../src/domain/seenItems.ts';
import { rightsBy } from '../rights.ts';

/** The site and the app, with nobody on them. */
const GROUND = { projects: ['site', 'app'].map((id) => ({ id, team: [] })), people: [{ id: 'dana' }] };

/** Dana's rights by a role that opens this, on these projects. */
function having(can: RoleRows, projects: 'all' | string[] = 'all'): ReturnType<typeof rightsBy> {
  return rightsBy({ id: 'R-1', name: 'Own', can }, GROUND, { projects, person: 'dana' });
}

/** Seeing the kind on the projects of the role. */
const SEE = { do: ['see'], whose: 'projects' } as const;

/** All of a plan. */
const WHOLE: RoleRows = Object.fromEntries(['plan', 'payments', 'costs', 'load', 'timeOff'].map((kind) => [kind, SEE]));

test('a rule is of the plan, but for the payments’ and the procurements’; one not known here is of none', () => {
  const money = PROBLEM_RULES.flatMap((rule) => (kindOfRule(rule) === 'plan' ? [] : [[rule, kindOfRule(rule)]]));
  assert.deepEqual(Object.fromEntries(money), {
    ...{ payOverdue: 'payments', payUnconfirmed: 'payments', payPartly: 'payments' },
    ...{ invoiceDate: 'payments', noInvoiceTask: 'payments', noRate: 'costs' },
  });
  assert.equal(kindOfRule('somethingNew'), null);
});

test('a problem of the plan is told to who sees the plan or everybody’s tasks, on the projects they do', () => {
  const asked = (can: RoleRows): boolean[] =>
    ['site', 'app', null].map((project) => isRuleSeen(having(can, ['site']), 'overdue', project));
  assert.deepEqual(
    [
      asked({ plan: SEE }),
      asked({ tasks: SEE }),
      asked({ tasks: { do: ['see'], whose: 'own' } }),
      asked({ payments: SEE }),
    ],
    [
      [true, false, false],
      [true, false, false],
      [false, false, false],
      [false, false, false],
    ],
  );
});

test('a problem of the money is told with the payments alone, and one of a rule not known here to nobody', () => {
  const [paid, spent, all] = [having({ payments: SEE }), having({ costs: SEE, plan: SEE }), having(WHOLE)];
  assert.deepEqual(
    [paid, spent].map((rights) => [isRuleSeen(rights, 'payOverdue'), isRuleSeen(rights, 'noRate')]),
    [
      [true, true],
      [false, false],
    ],
  );
  assert.equal(isRuleSeen(all, 'somethingNew'), false);
});

test('everything is seen only by who sees the tasks, the money, the load and the time off of every project', () => {
  const without = Object.keys(WHOLE).map((kind) =>
    isEverythingSeen(having(Object.fromEntries(Object.entries(WHOLE).filter(([one]) => one !== kind)))),
  );
  assert.deepEqual(
    [isEverythingSeen(having(WHOLE)), isEverythingSeen(having(WHOLE, ['site', 'app'])), without],
    [true, false, [false, false, false, false, false]],
  );
});

test.each([
  ['the plan’s, any task', { plan: SEE }, [true, true, false]],
  ['everybody’s tasks, any task', { tasks: SEE }, [true, true, false]],
  ['one’s own tasks, that alone', { tasks: { do: ['see'], whose: 'own' } }, [true, false, false]],
  ['the payments beside the plan, the invoice task too', { plan: SEE, payments: SEE }, [true, true, true]],
] as const)('by %s is sent whole on the projects of the role, and none on another or of none', (_who, can, site) => {
  const rights = having(can, ['site']);
  const tasks = (project: string | null): Placed[] => [
    { project, assignee: 'dana' },
    { project, assignee: null },
    { project, assignee: null, invoice: true },
  ];
  const sent = (project: string | null): boolean[] => tasks(project).map((one) => isItemWhole(rights, one));
  assert.deepEqual([sent('site'), sent('app'), sent(null)], [site, [false, false, false], [false, false, false]]);
});

test('every task there is and will be is whole with the payments and the work of every project', () => {
  const open = { plan: SEE, payments: SEE };
  assert.deepEqual(
    [having(open), having(open, ['site', 'app']), having({ plan: SEE }), having({ payments: SEE })].map((rights) =>
      isEveryTaskWhole(rights),
    ),
    [true, false, false, false],
  );
});
