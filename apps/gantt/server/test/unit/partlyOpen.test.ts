// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What one is told, and may decide, whose rights are not the same everywhere: on one project and not on another, over
 * some people, or of one kind without its neighbour.
 *
 * @remarks
 * Dana is on the site and Kim on the app.
 */
import assert from 'node:assert/strict';
import { workspaceMember, type GanttPlan, type ProjectsSeen, type RoleRow, type RoleRows } from '@vikha/domain';
import { test } from 'vitest';
import { checkDecided } from '../../src/domain/deciding.ts';
import { exported } from '../../src/domain/exporting.ts';
import { isArranging } from '../../src/domain/keepingTimeOff.ts';
import { membersSeen } from '../../src/domain/seatsSeen.ts';
import { OWNERS_RIGHTS, type Rights } from '../../src/domain/rights.ts';
import { planSeen } from '../../src/domain/seen.ts';
import { withDecisionsSeen } from '../../src/domain/seenDecisions.ts';
import { isItemWhole } from '../../src/domain/seenItems.ts';
import { mayWithTask } from '../../src/domain/taskRights.ts';
import { makeCheckDecision, makeDecisionChange } from '../decisions.ts';
import { makeWorkspaceView } from '../exporting.ts';
import { makeEmptyPlan, makePlanCost, makePlanPayment } from '../planning.ts';
import { rightsByEach } from '../rights.ts';
import { makeWorkspaceHolidays } from '../workspaces.ts';

/** Seeing, on the projects of the role. */
const SEE: RoleRow = { do: ['see'], whose: 'projects' };

/** Seeing everybody's records, whatever projects the role is given on. */
const SEE_ALL: RoleRow = { do: ['see'], whose: 'all' };

/** Changing, on the projects of the role. */
const CHANGE: RoleRow = { do: ['see', 'change'], whose: 'projects' };

/** The site and the app, a payment of each, and the site's fee for both. */
function makeShared(over: Partial<GanttPlan> = {}): GanttPlan {
  const people = ['dana', 'kim'].map((id) => ({ id, name: id, short: id, norm: 40 }));
  return makeEmptyPlan({
    people,
    projects: [
      { id: 'site', name: 'Site', priority: 1, team: ['dana'] },
      { id: 'app', name: 'App', priority: 2, team: ['kim'] },
    ],
    payments: [makePlanPayment({ project: 'site' }), makePlanPayment({ id: 'P-2', project: 'app' })],
    costs: [makePlanCost({ kind: 'fee', project: 'site', payments: ['P-1', 'P-2'] })],
    ...over,
  });
}

/** The rights by these rows, each on its projects. */
function having(...rows: readonly (readonly [RoleRows, ProjectsSeen])[]): Rights {
  return rightsByEach(rows, makeShared());
}

/** The plan as one with these rights is sent it. */
function sentTo(rights: Rights, plan = makeShared()): GanttPlan {
  return planSeen(plan, { rights, team: new Set(['dana', 'kim']) });
}

test('a fee is told with those of its payments that are open, on whichever project it stands', () => {
  const rights = having([{ costs: SEE }, 'all'], [{ payments: SEE }, ['site']]);
  const { costs = [], payments = [] } = sentTo(rights);
  assert.deepEqual([costs.map((cost) => cost.payments), payments.map(({ id }) => id)], [[['P-1']], ['P-1']]);
});

test.each(['people', 'load', 'timeOff'] as const)(
  'one who sees the site alone is sent everybody whose %s is open to them, and without it nobody of the app',
  (kind) => {
    const namesTo = (rights: Rights): string[] => sentTo(rights).people.map(({ id }) => id);
    assert.deepEqual(
      [namesTo(having([{ plan: SEE, [kind]: SEE_ALL }, ['site']])), namesTo(having([{ plan: SEE }, ['site']]))],
      [['dana', 'kim'], []],
    );
  },
);

test('a task nobody holds is not the own one of somebody who is nobody of the plan', () => {
  const rights = having([{ tasks: { do: ['see', 'change'], whose: 'own' } }, ['site']]);
  const task = { project: 'site', assignee: null };
  assert.deepEqual(
    [isItemWhole(rights, task), mayWithTask(rights, 'change', { ...task, isOver: false })],
    [false, false],
  );
});

test('a task of no project on the plan is sent whole to nobody', () => {
  assert.equal(isItemWhole(OWNERS_RIGHTS, { project: null, assignee: null }), false);
});

test('one who changes nothing but the procurements is told of the decisions about what they see', () => {
  const plan = makeShared({ checks: [makeCheckDecision()] });
  const told = (costs: RoleRow): number | undefined =>
    withDecisionsSeen(plan, having([{ plan: SEE, costs }, 'all'])).checks?.length;
  assert.deepEqual([told(CHANGE), told(SEE)], [1, 0]);
});

test('a check of a rule not known here is told only to one who sees everything, and switched by nobody', () => {
  const check = { rule: 'somethingNew', project: 'site' };
  const plan = makeShared({ checks: [makeCheckDecision(check)] });
  const open = { plan: CHANGE, payments: CHANGE, load: SEE, timeOff: SEE };
  const [most, all] = [having([open, 'all']), having([{ ...open, costs: CHANGE }, 'all'])];
  const deciding = {
    change: makeDecisionChange('check.off'),
    rights: all,
    people: new Set(['pm-1']),
    at: '2026-12-03',
  };
  assert.deepEqual(
    [most, all].map((rights) => withDecisionsSeen(plan, rights).checks?.length),
    [0, 1],
  );
  assert.throws(() => checkDecided(check, deciding), { name: 'DecisionRefusedError' });
});

test('a check of a project is switched by one who changes the plan of that project, not of another they see', () => {
  const rights = having([{ plan: CHANGE }, ['app']], [{ plan: SEE }, ['site']]);
  const deciding = { change: makeDecisionChange('check.off'), rights, people: new Set(['pm-1']), at: '2026-12-03' };
  assert.equal(checkDecided({ rule: 'overdue', project: 'app' }, deciding).project, 'app');
  assert.throws(() => checkDecided({ rule: 'overdue', project: 'site' }, deciding), { name: 'DecisionRefusedError' });
});

test('one who changes days off, though not deciding on them, is sent the public holidays whole', () => {
  const plan = makeShared({ holidays: { ...makeWorkspaceHolidays(), lists: { DE: [] } } });
  const listed = (timeOff: RoleRow): string[] =>
    Object.keys(sentTo(having([{ plan: SEE, timeOff }, 'all']), plan).holidays?.lists ?? {});
  assert.deepEqual([listed(CHANGE), listed(SEE)], [['DE'], []]);
});

test('of the members one is told of those whose cards are open to them', () => {
  const members = ['dana', 'kim'].map((person) => workspaceMember({ email: '', person, role: 'member' }));
  const seen = membersSeen(members, { roles: [], rights: having([{ people: SEE, team: SEE }, ['site']]) });
  assert.deepEqual(
    seen.map(({ person }) => person),
    ['dana'],
  );
});

test('one who may decide on their own days off alone decides on theirs and on nobody else’s; on a project’s people, on both', () => {
  const deciding = (whose: RoleRow['whose']): Rights =>
    rightsByEach([[{ timeOff: { do: ['see', 'decide'], whose } }, ['site', 'app']]], makeShared(), 'dana');
  assert.deepEqual(
    [deciding('own'), deciding('projects')].map((rights) =>
      ['dana', 'kim'].map((person) => isArranging(rights, 'timeOff.approve', person)),
    ),
    [
      [true, false],
      [true, true],
    ],
  );
});

test('a file holds the procurements of one who sees them without the payments, and no payment', () => {
  const from = { plan: makeShared(), view: makeWorkspaceView(), madeBy: '1.4.0', madeAt: '2026-12-03T20:15' };
  const rights = having([{ plan: SEE, costs: SEE }, 'all']);
  const { money } = exported(from, { rights, team: new Set() }, null);
  assert.deepEqual([money?.payments, money?.costs.map(({ id }) => id)], [[], ['C-1']]);
});
