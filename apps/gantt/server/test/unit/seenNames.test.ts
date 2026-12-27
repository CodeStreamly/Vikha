// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Whom and what a narrowed plan names: only the people of the seen records and the viewer, only seen tasks and
 * payments, and why somebody is away only to one who may know it.
 */
import assert from 'node:assert/strict';
import { ROLE_TEMPLATES, type Access, type GanttPlan } from '@vikha/domain';
import { test } from 'vitest';
import { planSeen } from '../../src/domain/seen.ts';
import { makeLogEntry } from '../factories.ts';
import { makeDayAway, makeEmptyPlan, makeMilestone, makePlanCost, makePlanPayment, makeViewer } from '../planning.ts';

/** The owner's rights over the site alone. */
const SITE: Access = { ...ROLE_TEMPLATES.owner, projects: ['site'] };

/** The site's rights without its money. */
const NO_MONEY: Access = { ...SITE, areas: { ...SITE.areas, money: 'none' } };

/** Rights over time off, every project seen. */
function makeTimeOffAccess(timeOff: Access['areas']['timeOff']): Access {
  const { member } = ROLE_TEMPLATES;
  return { ...member, areas: { ...member.areas, timeOff } };
}

/** A plan where each person is of one record: the site's, the app's, a procurement's of no project, or of none. */
function makeNamingPlan(): GanttPlan {
  const ids = ['worker', 'buyer', 'keeper', 'payer', 'other', 'idle'];
  return makeEmptyPlan({
    historyStart: '2026-11-01',
    people: ids.map((id) => ({ id, name: id, short: 'P', norm: 40 })),
    timeOff: ids.map((person) => makeDayAway({ person, note: `${person} is ill`, hours: 2 })),
    projects: ['site', 'app'].map((id) => ({ id, name: id, priority: 1, team: [] })),
    items: [
      makeMilestone({ key: 'AC-1', assignee: 'worker', parent: 'AC-2', epic: 'AC-2', blocks: ['AC-3', 'AC-9'] }),
      makeMilestone({ key: 'AC-2' }),
      makeMilestone({ key: 'AC-3', parent: 'AC-9', epic: 'AC-9' }),
      makeMilestone({ key: 'AC-9', project: 'app', assignee: 'other' }),
    ],
    payments: [
      makePlanPayment({ epic: 'AC-2', task: 'AC-3', log: [makeLogEntry('receipt.add', { by: 'payer' })] }),
      makePlanPayment({ id: 'P-2', epic: 'AC-9', task: 'AC-9' }),
      makePlanPayment({ id: 'P-9', project: 'app' }),
    ],
    costs: [
      makePlanCost({ owner: 'buyer' }),
      makePlanCost({ id: 'C-2', kind: 'fee', project: null, owner: 'keeper', payments: ['P-1', 'P-9'] }),
      makePlanCost({ id: 'C-9', project: 'app', owner: 'other' }),
    ],
  });
}

/** The people of the plan this access sees, as this person of it. */
function peopleFor(access: Access, person: string | null = null): string[] {
  return planSeen(makeNamingPlan(), makeViewer(access, person)).people.map(({ id }) => id);
}

test('one limited to the site sees the people its records name, and themselves when they are on the plan', () => {
  assert.deepEqual(
    [
      ...[peopleFor(SITE), peopleFor(SITE, 'idle'), peopleFor(SITE, 'stranger')],
      ...[peopleFor(NO_MONEY), peopleFor({ ...SITE, projects: [] }, 'idle')],
    ],
    [
      ['worker', 'buyer', 'keeper', 'payer'],
      ['worker', 'buyer', 'keeper', 'payer', 'idle'],
      ['worker', 'buyer', 'keeper', 'payer'],
      ['worker'],
      ['keeper', 'idle'],
    ],
  );
});

test('one who sees every project sees everyone, and every name as it was', () => {
  assert.deepEqual(planSeen(makeNamingPlan(), makeViewer(ROLE_TEMPLATES.owner, null)), makeNamingPlan());
});

test('the days away are only of the people seen', () => {
  const { timeOff } = planSeen(makeNamingPlan(), makeViewer(NO_MONEY, 'idle'));
  assert.deepEqual(
    timeOff.map(({ person }) => person),
    ['worker', 'idle'],
  );
});

test('a seen task and payment name only seen tasks, a seen fee only seen payments', () => {
  const plan = planSeen(makeNamingPlan(), makeViewer(SITE, null));
  assert.deepEqual(
    [
      plan.items.map(({ key, parent, epic, blocks }) => [key, parent, epic, blocks]),
      plan.payments?.map(({ id, epic, task }) => [id, epic, task]),
      plan.costs?.map(({ id, payments }) => [id, payments]),
    ],
    [
      [
        ['AC-1', 'AC-2', 'AC-2', ['AC-3']],
        ['AC-2', null, null, []],
        ['AC-3', null, null, []],
      ],
      [
        ['P-1', 'AC-2', 'AC-3'],
        ['P-2', null, null],
      ],
      [
        ['C-1', undefined],
        ['C-2', ['P-1']],
      ],
    ],
  );
});

test('a seen procurement’s history says who and when alone to one limited to the site, and all to one who is not', () => {
  const line = makeLogEntry('cost.edit', { summary: 'project: App → Site', comment: 'the app pays no more' });
  const plan = makeEmptyPlan({ costs: [makePlanCost({ log: [line] })] });
  const logFor = (access: Access): unknown => planSeen(plan, makeViewer(access, null)).costs?.[0]?.log;
  assert.deepEqual(
    [logFor(SITE), logFor(ROLE_TEMPLATES.owner)],
    [[{ ...line, summary: 'Procurement changed', comment: '' }], [line]],
  );
});

/** What the site's task says blocks it, seen so: a task of the site, its invoice task, one of the app, one the plan lacks. */
function blockersFor(access: Access, blockedBy = ['AC-3', 'AC-7', 'AC-9', 'ZZ-1']): unknown {
  const items = [
    makeMilestone({ blockedBy }),
    makeMilestone({ key: 'AC-3' }),
    makeMilestone({ key: 'AC-7', invoice: true }),
    makeMilestone({ key: 'AC-9', project: 'app' }),
  ];
  const [item] = planSeen(makeEmptyPlan({ items }), makeViewer(access, null)).items;
  return item !== undefined && 'blockedBy' in item ? item.blockedBy : 'not told';
}

test('AC1: a blocker is named only to one who sees it, and one outside the plan only to one who sees everything', () => {
  assert.deepEqual(
    [ROLE_TEMPLATES.owner, SITE, ROLE_TEMPLATES.member, NO_MONEY].map((access) => blockersFor(access)),
    [['AC-3', 'AC-7', 'AC-9', 'ZZ-1'], ['AC-3', 'AC-7'], ['AC-3', 'AC-9'], ['AC-3']],
  );
});

test('AC1: a task whose every blocker is not seen does not say that anything blocks it', () => {
  assert.deepEqual([blockersFor(SITE, ['AC-9']), blockersFor(SITE, ['ZZ-1'])], ['not told', 'not told']);
});

test('AC1: a task that nothing blocks does not say that anything blocks it', () => {
  const { items } = planSeen(makeNamingPlan(), makeViewer(SITE, null));
  assert.deepEqual(
    items.map((item) => [item.key, 'blockedBy' in item]),
    [
      ['AC-1', false],
      ['AC-2', false],
      ['AC-3', false],
    ],
  );
});

test('a fee of a plan with no payments yet names none', () => {
  const plan = makeNamingPlan();
  delete plan.payments;
  const seen = planSeen(plan, makeViewer(SITE, null));
  assert.deepEqual([seen.payments, seen.costs?.map(({ payments }) => payments)], [undefined, [undefined, []]]);
});

test('why somebody is away is told to one who may edit time off, and to the person themselves whatever their rights', () => {
  const told = (timeOff: Access['areas']['timeOff'], person: string | null): string[] =>
    planSeen(makeNamingPlan(), makeViewer(makeTimeOffAccess(timeOff), person)).timeOff.map(({ note }) => note);
  const all = makeNamingPlan().timeOff.map(({ note }) => note);
  assert.deepEqual(
    [told('edit', null), told('view', 'buyer'), told('view', null), told('none', 'buyer')],
    [all, ['', 'buyer is ill', '', '', '', ''], ['', '', '', '', '', ''], ['buyer is ill']],
  );
});

test('a day away whose reason is not told keeps its days and hours', () => {
  const [day] = planSeen(makeNamingPlan(), makeViewer(makeTimeOffAccess('view'), null)).timeOff;
  assert.deepEqual(day, { person: 'worker', from: '2026-12-07', to: '2026-12-07', note: '', hours: 2 });
});

test('one limited to the site is told by name alone whom its task was given to before', () => {
  const plan = makeNamingPlan();
  const made = { by: 'worker', at: '2026-12-01T10:00' };
  const line = { field: 'assignee', from: 'other', to: 'worker', ...made } as const;
  const items = plan.items.map((item) => (item.key === 'AC-1' ? { ...item, history: [line] } : item));
  const { people, items: seen } = planSeen({ ...plan, items }, makeViewer(SITE));
  assert.deepEqual(
    people.filter(({ id }) => id === 'other'),
    [{ id: 'other', name: 'other', short: 'P', norm: 40, nameOnly: true }],
  );
  assert.deepEqual(seen[0]?.history, [line]);
});
