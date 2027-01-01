// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The hours one without the load area sees: each task's as one sum of nobody on its first day, their own as logged;
 * whoever logged hours and is not of a project's people is not named to one limited to it, and no problem says who logged them.
 */
import assert from 'node:assert/strict';
import { problemSettingsOf, problemsOf, type GanttPlan, type RoleRows, type Worklog } from '@vikha/domain';
import { test } from 'vitest';
import type { Rights } from '../../src/domain/rights.ts';
import { isLoadDecisionSeen, isLoadProblemSeen } from '../../src/domain/seenHours.ts';
import { makeDismissed } from '../decisions.ts';
import { planSeen } from '../../src/domain/seen.ts';
import { problemsSeen } from '../../src/domain/seenProblems.ts';
import { makeEmptyPlan, makeMilestone, makeViewer, planSentTo } from '../planning.ts';
import { rightsByEach } from '../rights.ts';
import { type Access, ROLE_TEMPLATES } from '../setAreas.ts';

/** Hours of this person on the sub-task. */
function makeLog(person: string, date: string, hours: number): Worklog {
  return { person, date, hours, key: 'AC-1' };
}

/** Dana's sub-task on the site, with an hour of Dana's and eight of Omar's and Lina's. */
function makeLogged(): GanttPlan {
  const people = ['dana', 'omar', 'lina'].map((id) => ({ id, name: id, short: id, norm: 40 }));
  const task = { type: 'subtask', cat: 'progress', status: 'In Progress', assignee: 'dana', estimate: 9 } as const;
  const worklogs = [
    makeLog('omar', '2026-12-02', 5),
    makeLog('dana', '2026-12-02', 1),
    makeLog('lina', '2026-12-01', 2),
    makeLog('omar', '2026-12-03', 1),
  ];
  return makeEmptyPlan({ people, items: [makeMilestone(task)], worklogs });
}

/** The owner's rights with this load, over these projects. */
function makeAccess(load: Access['areas']['load'], projects: Access['projects'] = 'all'): Access {
  return { projects, areas: { ...ROLE_TEMPLATES.owner.areas, load } };
}

/** The problems one with this load is told: this person of the plan, or nobody of it. */
function told(load: Access['areas']['load'], person: string | null = null): string[] {
  const viewer = makeViewer(makeAccess(load), person);
  const on = { today: '2026-12-03', settings: null, whole: makeLogged() };
  return problemsSeen(planSentTo(makeLogged(), viewer), viewer, on).map(({ rule }) => rule);
}

test('without the load area a task’s hours are one sum on its first day, of nobody', () => {
  assert.deepEqual(planSentTo(makeLogged(), makeViewer(makeAccess('none'))).worklogs, [makeLog('', '2026-12-01', 9)]);
});

test('without the load area a person’s own hours stay as logged, apart from everybody else’s', () => {
  assert.deepEqual(planSentTo(makeLogged(), makeViewer(makeAccess('none'), 'omar')).worklogs, [
    makeLog('omar', '2026-12-02', 5),
    makeLog('omar', '2026-12-03', 1),
    makeLog('', '2026-12-01', 3),
  ]);
});

test('with the load area every hour says whose it is and when', () => {
  assert.deepEqual(planSentTo(makeLogged(), makeViewer(makeAccess('view'))).worklogs, makeLogged().worklogs);
});

test('one limited to the site is told who logged hours on it of its own people, and only with the load area', () => {
  const project = { id: 'site', name: 'Site', priority: 1, team: ['omar'] };
  const loggers = (load: Access['areas']['load']): string[] =>
    planSentTo({ ...makeLogged(), projects: [project] }, makeViewer(makeAccess(load, ['site']))).worklogs.map(
      ({ person }) => person,
    );
  assert.deepEqual([loggers('none'), loggers('view')], [[''], ['omar', 'dana', 'omar', '']]);
});

test('hours logged by another than the assignee are a problem told only with the load area', () => {
  assert.deepEqual([told('none'), told('view')], [[], ['hoursElsewhere']]);
});

test('that most hours of a task are another’s is told to neither of the two while the load of the other is closed to them', () => {
  const known = [told('none', 'omar'), told('none', 'dana'), told('view', 'omar')];
  assert.deepEqual(known, [[], [], ['hoursElsewhere']]);
});

test('a problem of another’s hours said not to be one is told to who sees the load of whom its facts name, and of nobody named to none', () => {
  const rights = makeViewer(makeAccess('none'), 'omar').rights;
  const facts = ['n=2;person=omar', 'n=2;person=lina', 'n=2'];
  assert.deepEqual(
    facts.map((said) => isLoadDecisionSeen(rights, makeDismissed({ rule: 'hoursElsewhere', facts: said }))),
    [true, false, false],
  );
});

/** Dana's rights, whose role opens the load of the site's people: of hers and of Omar's. */
function makeLeading(): Rights {
  const see = { do: ['see'], whose: 'projects' } as const;
  return rightsByEach(
    [[{ plan: see, load: see }, ['site']]],
    { projects: [{ id: 'site', team: ['omar'] }], people: [] },
    'dana',
  );
}

test('a word on another’s hours goes to who sees the load of the assignee and of everybody its facts name', () => {
  const facts = [
    'assignee=dana;who=omar',
    'assignee=dana;who=lina+omar',
    'assignee=lina;who=omar',
    'assignee=dana;hours=3;person=omar;total=4',
    'assignee=lina;hours=3;person=omar;total=4',
  ];
  const rights = makeLeading();
  const sent = facts.map((said) => isLoadDecisionSeen(rights, makeDismissed({ rule: 'hoursElsewhere', facts: said })));
  assert.deepEqual(sent, [true, false, false, true, false]);
});

test('a problem of another’s hours goes to who sees the load of the assignee and of everybody who logged', () => {
  const plan = makeLogged();
  const among = [plan.worklogs.filter(({ person }) => person !== 'lina'), plan.worklogs].map((worklogs) => {
    const problems = problemsOf({ ...plan, worklogs }, problemSettingsOf(null));
    return problems
      .filter(({ rule }) => rule === 'hoursElsewhere')
      .map((problem) => isLoadProblemSeen(makeLeading(), problem));
  });
  assert.deepEqual(among, [[true], [false]]);
});

test('hours on a milestone of no project are sent to who sees the plan of every project, also without the money', () => {
  const { areas } = makeAccess('view');
  const plan = { ...makeLogged(), items: [makeMilestone({ project: null })] };
  const sent = planSentTo(plan, makeViewer({ projects: 'all', areas: { ...areas, money: 'none' } }));
  assert.deepEqual(sent.worklogs, plan.worklogs);
});

/** The hours sent of a task and of an invoice of the site, two of each by Dana and by Omar, to Dana with these ticks. */
function hoursSentTo(can: RoleRows): string[] {
  const people = ['dana', 'omar'].map((id) => ({ id, name: id, short: id, norm: 40 }));
  const items = [
    makeMilestone({ type: 'task', assignee: 'omar' }),
    makeMilestone({ key: 'AC-2', type: 'task', invoice: true }),
  ];
  const worklogs = ['AC-1', 'AC-2'].flatMap((key) =>
    people.map(({ id }) => ({ ...makeLog(id, '2026-12-02', 2), key })),
  );
  const projects = [{ id: 'site', name: 'Site', priority: 1, team: ['dana', 'omar'] }];
  const plan = makeEmptyPlan({ people, projects, items, worklogs });
  const ground = { people, projects: [{ id: 'site', team: ['dana', 'omar'] }] };
  const viewer = { rights: rightsByEach([[can, ['site']]], ground, 'dana'), team: new Set(['dana', 'omar']) };
  return planSeen(plan, viewer).worklogs.map(({ key, person, hours }) => `${key} ${person} ${String(hours)}`);
}

test('where the costs are open every hour of the project is sent, on tasks that are not sent too', () => {
  const all = { do: ['see'], whose: 'projects' } as const;
  assert.deepEqual(
    [hoursSentTo({ costs: all, load: all }), hoursSentTo({ costs: all })],
    [
      ['AC-1 dana 2', 'AC-1 omar 2', 'AC-2 dana 2', 'AC-2 omar 2'],
      ['AC-1 dana 2', 'AC-2 dana 2', 'AC-1  2', 'AC-2  2'],
    ],
  );
});

test('where the costs are closed no hour tells of an invoice, and of a task not sent only one’s own do', () => {
  const all = { do: ['see'], whose: 'projects' } as const;
  assert.deepEqual(
    [hoursSentTo({ plan: all, load: all }), hoursSentTo({ payments: all })],
    [['AC-1 dana 2', 'AC-1 omar 2'], ['AC-1 dana 2']],
  );
});
