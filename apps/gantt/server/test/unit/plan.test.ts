// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The plan GanttApp draws, from the invented Jira items as tasks: projects, epics, statuses, hours, links, history, people, time off and
 * hours logged, all from the invented fixtures.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { GanttItem, GanttPlan } from '@vikha/domain';
import { buildPlan, type Sources } from '../../src/domain/plan.ts';
import type { RawItem } from '../../src/infrastructure/atlassian/raw.ts';
import { taskOf } from '../../src/infrastructure/atlassian/tasks.ts';
import type { TimeOff } from '../../src/domain/timeOff.ts';
import { rawItems, sources } from '../support.ts';

/** The plan of these sources and its items by key. */
function planOf(src: Sources = sources()): readonly [GanttPlan, Map<string, GanttItem>] {
  const plan = buildPlan(src);
  return [plan, new Map(plan.items.map((item) => [item.key, item]))];
}

/** One item of the fixtures' plan. */
function itemOf(key: string): GanttItem | undefined {
  return planOf()[1].get(key);
}

/** The fixtures' sources with these Jira items as their tasks. */
function over(items: readonly RawItem[]): Sources {
  return sources({ tasks: items.map(taskOf) });
}

/** The time off the calendar alone gives, for these events. */
function calendarOnly(...events: TimeOff[]): GanttPlan['timeOff'] {
  return planOf(sources({ timeOff: events }))[0].timeOff.filter((entry) => entry.note !== 'Day off');
}

/** The fixtures' items with one item's history entries added. */
function withHistories(
  key: string,
  ...histories: NonNullable<NonNullable<RawItem['changelog']>['histories']>
): RawItem[] {
  return rawItems().map((raw) =>
    raw.key === key ? { ...raw, changelog: { histories: [...(raw.changelog?.histories ?? []), ...histories] } } : raw,
  );
}

test('the top level carries the day, the pull, the history start and the site', () => {
  const [plan] = planOf();
  assert.equal(plan.today, '2026-12-03');
  assert.equal(plan.asOf, '2026-12-03T19:40');
  assert.equal(plan.taskUrlBase, 'https://example.atlassian.net/browse/');
  assert.equal(plan.historyStart, '2026-11-09');
  assert.deepEqual(Object.keys(plan).sort(), [
    'asOf',
    'historyStart',
    'items',
    'people',
    'projects',
    'taskUrlBase',
    'timeOff',
    'today',
    'worklogs',
  ]);
});

test('items take their project and epic from their parents', () => {
  assert.equal(itemOf('AC-2')?.project, 'acmewebsite');
  assert.equal(itemOf('AC-2')?.epic, null);
  assert.equal(itemOf('AC-3')?.epic, 'AC-2');
  assert.equal(itemOf('AC-4')?.project, 'acmewebsite');
  assert.equal(itemOf('AC-4')?.epic, 'AC-2');
});

test('an item without a project is left out', () => {
  assert.equal(itemOf('AC-6'), undefined);
});

test('an LOE epic, an invoice task and the types are marked', () => {
  assert.equal(itemOf('AC-1')?.loe, true);
  assert.equal(itemOf('AC-1')?.type, 'epic');
  assert.equal(itemOf('AC-5')?.invoice, true);
  assert.equal(itemOf('AC-5')?.type, 'task');
  assert.equal(itemOf('AC-4')?.type, 'subtask');
  assert.equal(itemOf('AC-2')?.loe, undefined);
});

test('statuses map to the chart', () => {
  assert.deepEqual([itemOf('AC-4')?.status, itemOf('AC-4')?.cat], ['In Review', 'progress']);
  assert.deepEqual(
    [itemOf('AC-5')?.status, itemOf('AC-5')?.cat, itemOf('AC-5')?.closed],
    ['Done', 'done', '2026-12-02'],
  );
  assert.equal(itemOf('AC-2')?.closed, null);
});

test('hours are on sub-tasks only', () => {
  assert.deepEqual([itemOf('AC-4')?.estimate, itemOf('AC-4')?.spent], [8, 1.5]);
  assert.deepEqual([itemOf('AC-3')?.estimate, itemOf('AC-3')?.spent], [null, null]);
});

test('blocks keep only links inside the plan', () => {
  assert.deepEqual(itemOf('AC-3')?.blocks, ['AC-5']);
});

test('a blocked item says since when and why', () => {
  assert.equal(itemOf('AC-3')?.blockedSince, '2026-11-25');
  assert.equal(itemOf('AC-3')?.blockedNote, "Waiting for the client's texts");
});

test('every change of a date is in the history', () => {
  assert.deepEqual(itemOf('AC-2')?.history, [
    { field: 'due', from: '2026-12-11', to: '2026-12-18', by: 'pm-1', at: '2026-11-20' },
  ]);
});

test('people come from the team file with their Jira names', () => {
  const person = planOf()[0].people.find((p) => p.id === 'dev-1');
  assert.deepEqual(person, { id: 'dev-1', name: 'Dana Developer', short: 'DD', norm: 30 });
});

test('time off comes from the calendar by alias and from the team file', () => {
  assert.deepEqual(planOf()[0].timeOff, [
    { person: 'dev-1', from: '2026-12-07', to: '2026-12-08', note: 'Vacation — Danka', hours: null },
    { person: 'dev-1', from: '2026-12-24', to: '2026-12-26', note: 'Day off', hours: null },
  ]);
});

test('an event whose title names nobody belongs to its creator', () => {
  const event = {
    summary: 'Appointment with doctor ',
    first: '2026-12-02',
    last: '2026-12-02',
    creator: 'dana@acme.example',
    hours: 2,
  };
  assert.deepEqual(calendarOnly(event), [
    { person: 'dev-1', from: '2026-12-02', to: '2026-12-02', note: 'Appointment with doctor', hours: 2 },
  ]);
});

test('the title wins over the creator', () => {
  const event = {
    summary: 'Day off — Pat',
    first: '2026-12-02',
    last: '2026-12-02',
    creator: 'dana@acme.example',
    hours: null,
  };
  assert.deepEqual(
    calendarOnly(event).map((entry) => entry.person),
    ['pm-1'],
  );
});

test('an event of nobody on the chart is dropped', () => {
  const event = {
    summary: 'Dentist',
    first: '2026-12-02',
    last: '2026-12-02',
    creator: 'stranger@acme.example',
    hours: 1,
  };
  assert.deepEqual(calendarOnly(event), []);
});

test("part of a day takes at most the person's working day", () => {
  const event = { summary: 'Half day — Danka', first: '2026-12-02', last: '2026-12-02', creator: '', hours: 9 };
  assert.equal(calendarOnly(event)[0]?.hours, 6);
});

test('projects come with their priority and team', () => {
  assert.deepEqual(planOf()[0].projects, [
    { id: 'acmewebsite', name: 'Acme — Website', priority: 9, team: ['dev-1', 'pm-1'] },
  ]);
});

test('the same input gives the same plan', () => {
  assert.deepEqual(buildPlan(sources()), buildPlan(sources()));
});

test('project ids read back from the address', () => {
  const ids = planOf()[0].projects.map((p) => p.id);
  assert.ok(ids.length > 0 && ids.every((id) => /^[a-z0-9]+$/u.test(id)));
});

test('who changed a date is named even outside the team', () => {
  const items = withHistories('AC-1', {
    created: '2026-11-20T10:00:00.000+0200',
    author: { accountId: 'acc-outside', displayName: 'Outside Person' },
    items: [],
  });
  const person = planOf(over(items))[0].people.find((p) => p.id === 'acc-outside');
  assert.equal(person?.name, 'Outside Person');
});

test('a Jira login gives way to the name in the team file', () => {
  const items = rawItems().map((raw) =>
    raw.fields?.assignee?.accountId === 'dev-1'
      ? { ...raw, fields: { ...raw.fields, assignee: { accountId: 'dev-1', displayName: 'dana.d' } } }
      : raw,
  );
  assert.equal(planOf(over(items))[0].people.find((p) => p.id === 'dev-1')?.name, 'Dana');
});

test('hours logged in the last 26 weeks count, by their author', () => {
  const worklogs = [
    { author: { accountId: 'dev-1' }, started: '2026-12-01T10:00:00.000+0200', timeSpentSeconds: 5400 },
    { author: { accountId: 'pm-1' }, started: '2026-11-30T23:30:00.000+0200', timeSpentSeconds: 3600 },
    { author: { accountId: 'dev-1' }, started: '2026-01-01T10:00:00.000+0200', timeSpentSeconds: 3600 },
    { author: { accountId: 'dev-1' }, started: '2026-12-02T10:00:00.000+0200', timeSpentSeconds: 0 },
    { started: '2026-12-02T10:00:00.000+0200', timeSpentSeconds: 600 },
  ];
  const items = rawItems().map((raw) => (raw.key === 'AC-1' ? { ...raw, worklogs } : raw));
  assert.deepEqual(planOf(over(items))[0].worklogs, [
    { person: 'pm-1', date: '2026-11-30', hours: 1, key: 'AC-1' },
    { person: 'dev-1', date: '2026-12-01', hours: 1.5, key: 'AC-1' },
  ]);
});

test('an app account is not a person', () => {
  const items = withHistories(
    'AC-2',
    {
      created: '2026-11-21T12:00:00.000+0200',
      author: { accountId: 'bot-1', displayName: 'Automation for Jira', accountType: 'app' },
      items: [{ field: 'status', fieldId: 'status', from: '1', to: '3', toString: null }],
    },
    {
      created: '2026-11-22T12:00:00.000+0200',
      author: { accountId: 'guest-1', displayName: 'Gina Guest', accountType: 'atlassian' },
      items: [{ field: 'status', fieldId: 'status', from: '3', to: '1', toString: null }],
    },
  );
  const ids = planOf(over(items))[0].people.map((p) => p.id);
  assert.deepEqual([ids.includes('bot-1'), ids.includes('guest-1')], [false, true]);
});
