// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The decisions one person is told of: inside the team, of a rule whose area they see, about a project they see; the
 * rest are known to the server alone, which leaves out what they are about.
 */
import assert from 'node:assert/strict';
import type { CheckDecision, Dismissal, GanttPlan, Problem } from '@vikha/domain';
import { test } from 'vitest';
import { planSeen } from '../../src/domain/seen.ts';
import { decisionsUntold, withDecisionsSeen, withDismissalsTold } from '../../src/domain/seenDecisions.ts';
import { makeCheckDecision, makeDismissed } from '../decisions.ts';
import { makeAreasAccess, makeEmptyPlan, makeMilestone, makeViewer } from '../planning.ts';
import { rightsTo } from '../rights.ts';
import type { Access } from '../setAreas.ts';

/** The checks decided about: the site's and the app's charter, the workspace's hours over the norm, the site's late money. */
function makeChecks(): CheckDecision[] {
  return [
    makeCheckDecision(),
    makeCheckDecision({ project: 'app' }),
    makeCheckDecision({ rule: 'overNorm', project: null }),
    makeCheckDecision({ rule: 'payOverdue' }),
  ];
}

/** A plan with those checks, a problem of the app's said not to be one, and a mark on a task of each project. */
function makeDecided(): GanttPlan {
  return makeEmptyPlan({
    projects: ['site', 'app'].map((id) => ({ id, name: id, priority: 1, team: [] })),
    items: [makeMilestone(), makeMilestone({ key: 'AC-2', project: 'app' })],
    checks: makeChecks(),
    dismissed: [makeDismissed({ project: 'app' })],
    marks: { 'AC-1': { noDate: true }, 'AC-2': { noDate: true } },
  });
}

/** This plan with the decisions one with this access is told of. */
function seenBy(plan: GanttPlan, access: Access): GanttPlan {
  return withDecisionsSeen(plan, rightsTo(access));
}

/** Which of the checks one with this access is told of, each by its rule and project, and how many problems. */
function told(access: Access): [string[], number] {
  const { checks = [], dismissed = [] } = seenBy(makeDecided(), access);
  return [checks.map(({ rule, project }) => `${rule} ${project ?? '*'}`), dismissed.length];
}

test('one who sees everything is told of every decision, and none is kept from them', () => {
  const plan = makeDecided();
  assert.deepEqual(seenBy(plan, makeAreasAccess()), plan);
  assert.deepEqual(decisionsUntold(plan, seenBy(plan, makeAreasAccess())), { checks: [], dismissed: [] });
});

test('one limited to the site is told of its decisions and of the whole workspace’s, never of the app’s', () => {
  assert.deepEqual(told(makeAreasAccess({}, ['site'])), [['charterMissing site', 'overNorm *', 'payOverdue site'], 0]);
});

test('a decision about money or about a person’s load goes only with that area', () => {
  assert.deepEqual(
    [told(makeAreasAccess({ money: 'none' }))[0], told(makeAreasAccess({ load: 'none' }))[0]],
    [
      ['charterMissing site', 'charterMissing app', 'overNorm *'],
      ['charterMissing site', 'charterMissing app', 'payOverdue site'],
    ],
  );
});

test('one who sees neither the people nor edits anything is told of no decision, and the server knows of each', () => {
  const [plan, outside] = [makeDecided(), makeAreasAccess({ people: 'none', chart: 'view', money: 'view' })];
  const { checks, dismissed } = decisionsUntold(plan, seenBy(plan, outside));
  assert.deepEqual([told(outside), checks, dismissed.length], [[[], 0], makeChecks(), 1]);
});

test('one who sees the people is told of the decisions without editing anything', () => {
  const [checks, dismissed] = told(makeAreasAccess({ people: 'view', chart: 'view', money: 'view' }));
  assert.deepEqual(
    [checks, dismissed],
    [['charterMissing site', 'charterMissing app', 'overNorm *', 'payOverdue site'], 1],
  );
});

test('one who edits the chart or the money decides, so is told of the decisions without seeing the people', () => {
  const [chart, money] = [
    makeAreasAccess({ people: 'none', money: 'none' }),
    makeAreasAccess({ people: 'none', chart: 'view', money: 'edit' }),
  ];
  assert.deepEqual([told(chart)[0].length, told(money)[0].length], [3, 4]);
});

test('the marks go with their tasks, whoever reads the plan', () => {
  const seen = planSeen(makeDecided(), makeViewer(makeAreasAccess({}, ['site'])));
  assert.deepEqual(seen.marks, { 'AC-1': { noDate: true } });
});

test('a plan nobody decided about has no decisions, and nothing is kept from anyone', () => {
  const plan = makeEmptyPlan();
  assert.deepEqual(seenBy(plan, makeAreasAccess()), plan);
  assert.deepEqual(decisionsUntold(plan, plan), { checks: [], dismissed: [] });
});

test('the problems are looked for only where something was said of them and the reader does not see everything', () => {
  const asked: string[] = [];
  const read = (dismissed: Dismissal[], areas: Partial<Access['areas']>): void => {
    const problems = (): Problem[] => (asked.push(`${String(dismissed.length)} ${areas.money ?? 'edit'}`), []);
    withDismissalsTold(
      makeEmptyPlan(),
      { whole: makeEmptyPlan({ dismissed }), problems },
      rightsTo(makeAreasAccess(areas)),
    );
  };
  read([], { money: 'none' });
  read([makeDismissed()], {});
  read([makeDismissed()], { money: 'none' });
  assert.deepEqual(asked, ['1 none']);
});
