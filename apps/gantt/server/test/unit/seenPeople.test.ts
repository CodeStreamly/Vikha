// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Whoever a history sent to a person names, a task's, a payment's, a card's or any other, is on the plan sent with it, whatever projects are
 * open to them: by name alone when no other record sent names them, and nothing of theirs is followed further.
 *
 * @remarks
 * Dana (`dev-1`) and Pat (`pm-1`) are the workspace's own people. Lee (`dev-9`) is not, and holds only an invoice task
 * of the site; so does Kim (`dev-8`).
 */
import assert from 'node:assert/strict';
import type { GanttPlan } from '@vikha/domain';
import { test } from 'vitest';
import { withCard } from '../../src/domain/keepingCards.ts';
import { peopleReached } from '../../src/domain/seen.ts';
import { makeCardStep, makeKeptCard } from '../cards.ts';
import {
  makeEmptyPlan,
  makeMilestone,
  makeMove,
  makePlanCost,
  makePlanPayment,
  makeViewer,
  planSentTo,
} from '../planning.ts';
import { makeCheckDecision, makeDismissed } from '../decisions.ts';
import { makeLogEntry } from '../factories.ts';
import {
  DECIDING,
  makeApproved,
  makeDecidedPlan,
  makeLeeByName,
  makeMemberAccess,
  makePeoplePlan,
  TEAM,
} from '../namedPeople.ts';
import { type Access, ROLE_TEMPLATES } from '../setAreas.ts';

/** The sets of projects open to a person. */
const OPENED: readonly Access['projects'][] = [['site', 'app'], ['site'], ['app'], [], 'all'];

/** The plan's people, each of these with a card changed by the one named beside them. */
function makeCarded(authors: Readonly<Record<string, string>>): GanttPlan['people'] {
  return makePeoplePlan().people.map((one) => {
    const by = authors[one.id];
    return by === undefined ? one : withCard(one, makeKeptCard({ person: one.id, log: [makeCardStep({ by })] }));
  });
}

/** The ids of the people sent to Dana. */
function sentTo(plan: GanttPlan, access: Access): string[] {
  return planSentTo(plan, makeViewer(access, 'dev-1', TEAM)).people.map(({ id }) => id);
}

for (const projects of OPENED) {
  const [open, others] = [`with ${JSON.stringify(projects)} open`, projects === 'all' ? ['pm-1'] : []];

  test(`${open}, whoever decided on a person’s own time off is sent with it`, () => {
    const plan = makePeoplePlan({ timeOff: [makeApproved('dev-1', 'dev-9')] });
    const { people, timeOff } = planSentTo(plan, makeViewer(makeMemberAccess(projects), 'dev-1', TEAM));
    assert.deepEqual([people.map(({ id }) => id), timeOff], [['dev-1', ...others, 'dev-9'], plan.timeOff]);
  });

  test(`${open}, whoever changed a card a person sees is sent with it`, () => {
    const plan = makePeoplePlan({ people: makeCarded({ 'dev-1': 'dev-9' }) });
    assert.deepEqual(sentTo(plan, makeMemberAccess(projects)), ['dev-1', ...others, 'dev-9']);
  });

  test(`${open}, whoever changed the card of one there by name alone is not sent`, () => {
    const plan = makePeoplePlan({ people: makeCarded({ 'dev-1': 'dev-9', 'dev-9': 'dev-8' }) });
    assert.deepEqual(sentTo(plan, makeMemberAccess(projects)), ['dev-1', ...others, 'dev-9']);
  });
}

test('one who edits time off is sent whoever decided on a colleague’s, and one who only looks at it is not', () => {
  const items = [...makePeoplePlan().items, makeMilestone({ project: 'app', assignee: 'pm-1' })];
  const plan = makePeoplePlan({ items, timeOff: [makeApproved('pm-1', 'dev-9')] });
  const sent = (['edit', 'view'] as const).flatMap((timeOff) =>
    (['all', ['app']] as const).map((projects) => sentTo(plan, makeMemberAccess(projects, { timeOff }))),
  );
  assert.deepEqual(sent, [[...TEAM, 'dev-9'], [...TEAM, 'dev-9'], TEAM, TEAM]);
});

test('whoever only the time off or the card of one not sent names is not sent', () => {
  const plan = makePeoplePlan({ people: makeCarded({ 'dev-9': 'dev-8' }), timeOff: [makeApproved('dev-9', 'dev-8')] });
  const editing = OPENED.map((projects) => sentTo(plan, makeMemberAccess(projects, { timeOff: 'edit' })));
  assert.deepEqual(editing, [['dev-1'], ['dev-1'], ['dev-1'], ['dev-1'], TEAM]);
});

test('with the time off decided inside the team, or with none, only the team is sent to one who sees every project', () => {
  const plans = [makePeoplePlan({ timeOff: [makeApproved('dev-1', 'pm-1')] }), makePeoplePlan()];
  assert.deepEqual(
    plans.map((plan) => sentTo(plan, makeMemberAccess('all'))),
    [TEAM, TEAM],
  );
});

test('one with the money area and every project is sent everybody', () => {
  const plan = makePeoplePlan({ timeOff: [makeApproved('dev-1', 'dev-9')] });
  assert.deepEqual(sentTo(plan, makeMemberAccess('all', { money: 'view' })), [...TEAM, 'dev-9', 'dev-8']);
});

test('a plan with nobody on it is sent with nobody', () => {
  assert.deepEqual(
    OPENED.map((projects) => sentTo(makeEmptyPlan(), makeMemberAccess(projects))),
    [[], [], [], [], []],
  );
});

test('one there by name alone brings who they are and nothing else, and nobody they name is sent', () => {
  const { people, timeOff } = planSentTo(makeDecidedPlan(), makeViewer(DECIDING, 'dev-1', TEAM));
  assert.deepEqual(
    [people.map(({ id }) => id), people[2], timeOff.map(({ person }) => person)],
    [[...TEAM, 'dev-9'], makeLeeByName(), ['pm-1']],
  );
});

test('one there by name alone is said to be, and whoever’s records are sent is not, the same person too', () => {
  const [plan, whole] = [makeDecidedPlan(), makeMemberAccess('all', { money: 'view', timeOff: 'edit' })];
  const said = [DECIDING, whole].map((access) =>
    planSentTo(plan, makeViewer(access, 'dev-1', TEAM)).people.map((one) => [one.id, 'nameOnly' in one]),
  );
  const team = TEAM.map((id) => [id, false]);
  assert.deepEqual(said, [
    [...team, ['dev-9', true]],
    [...team, ['dev-9', false], ['dev-8', false]],
  ]);
});

test('whoever decided on a person’s own time off or changed their card comes by name alone', () => {
  const { people } = makeDecidedPlan();
  const lee = people.filter(({ id }) => id === 'dev-9');
  const others = makeCarded({ 'dev-1': 'dev-9' }).filter(({ id }) => id !== 'dev-9');
  const plans = [
    makePeoplePlan({ people, timeOff: [makeApproved('dev-1', 'dev-9')] }),
    makePeoplePlan({ people: [...others, ...lee] }),
  ];
  const sent = plans.flatMap((plan) =>
    OPENED.map((projects) => planSentTo(plan, makeViewer(makeMemberAccess(projects), 'dev-1', TEAM)).people.at(-1)),
  );
  assert.deepEqual(sent, Array(10).fill(makeLeeByName()));
});

test('whoever decided on the time off of one who changed a card is not sent to one who edits time off', () => {
  const plan = makePeoplePlan({ people: makeCarded({ 'dev-1': 'dev-9' }), timeOff: [makeApproved('dev-9', 'dev-8')] });
  const seen = OPENED.map((projects) =>
    planSentTo(plan, makeViewer(makeMemberAccess(projects, { timeOff: 'edit' }), 'dev-1', TEAM)),
  );
  assert.deepEqual(
    seen.map(({ people, timeOff }) => [people.map(({ id }) => id), timeOff]),
    OPENED.map((projects) => [projects === 'all' ? [...TEAM, 'dev-9'] : ['dev-1', 'dev-9'], []]),
  );
});

test('one with the money area and the site is sent whole whoever its invoice tasks name, and by name who decided on them', () => {
  const site = makeMemberAccess(['site'], { money: 'view', timeOff: 'edit' });
  const { items } = makePeoplePlan();
  const plan = { ...makeDecidedPlan(), items: items.filter(({ assignee }) => assignee === 'dev-9') };
  const { people, timeOff } = planSentTo(plan, makeViewer(site, 'dev-1', TEAM));
  assert.deepEqual(
    [people.map(({ id, norm, leave }) => [id, norm, leave]), timeOff],
    [
      [
        ['dev-1', 40, undefined],
        ['dev-9', 25, { days: 20 }],
        ['dev-8', 40, undefined],
      ],
      plan.timeOff.slice(1),
    ],
  );
});

/** The app with Pat's task, each part of the plan in turn changed by Lee and by nobody else, by the part's name. */
function makeChangedByLee(): Readonly<Record<string, GanttPlan>> {
  const [plan, line] = [makeDecidedPlan(), { by: 'dev-9' }];
  const [task, project] = [{ project: 'app', assignee: 'pm-1' }, 'app'];
  const base = { ...plan, items: [...makePeoplePlan().items, makeMilestone(task)], timeOff: plan.timeOff.slice(1) };
  const before = { name: 'App', code: null, formerNames: [], step: 0 };
  const renamed = { log: [{ ...makeLogEntry('project.edit' as const, line), before }] };
  return {
    'due day': { ...base, items: [...makePeoplePlan().items, makeMilestone({ ...task, history: [makeMove(line)] })] },
    payment: { ...base, payments: [makePlanPayment({ project, log: [makeLogEntry('receipt.add', line)] })] },
    procurement: { ...base, costs: [makePlanCost({ project, log: [makeLogEntry('cost.add', line)] })] },
    project: { ...base, projects: base.projects.map((one) => ({ ...one, ...renamed })) },
    check: { ...base, checks: [makeCheckDecision({ project, ...line })] },
    'time off': { ...base, timeOff: [...base.timeOff, makeApproved('pm-1', 'dev-9')] },
    card: {
      ...base,
      people: base.people.map((one) =>
        one.id === 'pm-1' ? withCard(one, makeKeptCard({ person: one.id, log: [makeCardStep(line)] })) : one,
      ),
    },
  };
}

test.each(Object.entries(makeChangedByLee()))(
  'whoever only the history of a %s names comes by name alone, and nobody they name is sent',
  (_part, plan) => {
    const access = { ...ROLE_TEMPLATES.owner, projects: ['app'] };
    const { people, timeOff } = planSentTo(plan, makeViewer(access, 'dev-1', TEAM));
    assert.deepEqual(
      [people.map(({ id }) => id), people[2], timeOff.filter(({ person }) => person === 'dev-9')],
      [[...TEAM, 'dev-9'], makeLeeByName(), []],
    );
  },
);

test('whoever moved a due day comes by name alone to one who edits time off, of the app and of every project', () => {
  const plan = makeChangedByLee()['due day'] ?? makeEmptyPlan();
  const seen = ([['app'], 'all'] as const).map((projects) =>
    planSentTo(plan, makeViewer(makeMemberAccess(projects, { timeOff: 'edit' }), 'dev-1', TEAM)),
  );
  assert.deepEqual(
    seen.map(({ people, timeOff }) => [people.map(({ id }) => id), people[2], timeOff]),
    Array(2).fill([[...TEAM, 'dev-9'], makeLeeByName(), []]),
  );
});

test('one who holds only an invoice task is not sent for an hour or a decision that is not told', () => {
  const task = makeMilestone({ assignee: 'dev-1' });
  const { items } = makePeoplePlan();
  const plan = makePeoplePlan({
    items: [task, ...items],
    worklogs: [{ person: 'dev-9', date: '2026-12-01', hours: 1, key: task.key }],
  });
  const decided = makePeoplePlan({ items, checks: [makeCheckDecision({ by: 'dev-9' })] });
  const sent = [
    ...(['none', 'view'] as const).map((load) => sentTo(plan, makeMemberAccess('all', { load }))),
    ...(['none', 'view'] as const).map((people) => sentTo(decided, makeMemberAccess('all', { people }))),
  ];
  assert.deepEqual(sent, [TEAM, [...TEAM, 'dev-9'], TEAM, [...TEAM, 'dev-9']]);
});

test('one no invoice task names is sent to one who sees every project, whatever else names them is told or not', () => {
  const items = [makeMilestone()];
  const plans = [
    makePeoplePlan({ items, worklogs: [{ person: 'dev-9', date: '2026-12-01', hours: 1, key: 'AC-1' }] }),
    makePeoplePlan({ items: [makeMilestone(), ...items], dismissed: [makeDismissed({ by: 'dev-9' })] }),
    makePeoplePlan({ items, checks: [makeCheckDecision({ by: 'dev-9' })] }),
    makePeoplePlan({ items, costs: [makePlanCost({ owner: 'dev-9' })] }),
    makePeoplePlan({ items, payments: [makePlanPayment({ log: [makeLogEntry('receipt.add', { by: 'dev-9' })] })] }),
  ];
  const sent = plans.map((plan) => sentTo(plan, makeMemberAccess('all', { load: 'none', people: 'none' })));
  assert.deepEqual(sent, Array(5).fill([...TEAM, 'dev-9', 'dev-8']));
});

test('a person reaches the people whose records they are sent, never one there by name alone', () => {
  const [plan, viewer] = [makeDecidedPlan(), makeViewer(DECIDING, 'dev-1', TEAM)];
  assert.deepEqual(
    peopleReached(plan, viewer).map(({ id }) => id),
    TEAM,
  );
});

test('whoever only moved a day of an invoice task is neither sent nor reached without the money area, and is both with it', () => {
  const items = [makeMilestone({ assignee: 'pm-1', invoice: true, history: [makeMove({ by: 'dev-9' })] })];
  const plan = makePeoplePlan({ items, people: makePeoplePlan().people.filter(({ id }) => id !== 'dev-8') });
  const accesses = (['none', 'view'] as const).map((money) => makeMemberAccess('all', { money }));
  const reached = accesses.map((access) => peopleReached(plan, makeViewer(access, 'dev-1', TEAM)));
  assert.deepEqual(
    [accesses.map((access) => sentTo(plan, access)), reached.map((people) => people.map(({ id }) => id))],
    Array(2).fill([TEAM, [...TEAM, 'dev-9']]),
  );
});
