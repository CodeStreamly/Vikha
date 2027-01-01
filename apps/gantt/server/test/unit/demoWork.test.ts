// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The demo studio's work as its tracker answers it on a day: a task as an item, under way from its first day, its
 * hours spread over its working days, the hand-overs before time off, and the projects ranked.
 *
 * @remarks
 * The studio's timeline is fixed by its seeds and the catalog pins Faker, so the tasks named here are the invented data
 * itself, asserted as they are; the rule each follows is named in its title.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { buildPlan } from '../../src/domain/plan.ts';
import { ranksOn, workOn } from '../../src/infrastructure/demo/work.ts';
import { sources } from '../support.ts';

const TODAY = '2026-12-18';

test('a done task as the tracker answers it: made a week before it starts, closed on its last day, its hours spent', () => {
  const work = new Map(workOn(TODAY).map((task) => [task.item.key, task]));
  assert.deepEqual(
    [work.get('DEMO-102')?.item, work.get('DEMO-102')?.people, work.get('DEMO-105')?.item.labels],
    [
      {
        key: 'DEMO-102',
        type: 'task',
        title: "Interviews with the client's team",
        parent: 'DEMO-101',
        assignee: 'acct-sofia',
        estimate: 25,
        project: null,
        epic: null,
        start: '2026-01-12',
        due: '2026-01-22',
        status: 'Done',
        cat: 'done',
        spent: 24,
        blocks: ['DEMO-104'],
        created: '2026-01-05',
        closed: '2026-01-22',
        history: [],
        labels: [],
      },
      [{ id: 'acct-sofia', name: 'acct-sofia' }],
      ['invoice'],
    ],
  );
});

test("each milestone blocks its project's next one, and the last none", () => {
  const first = workOn(TODAY).filter(({ item }) => item.type === 'epic' && /^DEMO-1\d\d$/u.test(item.key));
  assert.deepEqual(
    first.map(({ item }) => [item.key, item.blocks]),
    [
      ['DEMO-101', ['DEMO-106']],
      ['DEMO-106', ['DEMO-111']],
      ['DEMO-111', ['DEMO-118']],
      ['DEMO-118', []],
    ],
  );
});

test('a task waits for the last one before it in its milestone that ends before it starts', () => {
  const holding = workOn(TODAY)
    .map(({ item }) => item)
    .filter((item) => item.type === 'task' && /^DEMO-1\d\d$/u.test(item.key) && item.blocks.length > 0);
  assert.deepEqual(
    holding.map((item) => [item.key, item.due, item.blocks]),
    [
      ['DEMO-102', '2026-01-22', ['DEMO-104']],
      ['DEMO-103', '2026-01-29', ['DEMO-105']],
      ['DEMO-109', '2026-03-09', ['DEMO-110']],
      ['DEMO-112', '2026-04-03', ['DEMO-114', 'DEMO-115']],
      ['DEMO-114', '2026-04-24', ['DEMO-116']],
      ['DEMO-115', '2026-05-01', ['DEMO-117']],
      ['DEMO-119', '2026-05-21', ['DEMO-121']],
    ],
  );
});

test('the open task begun last is blocked from its third day to its last by one outside the plan', () => {
  const blocked = (day: string): unknown[] =>
    workOn(day)
      .filter(({ item }) => item.status === 'Blocked')
      .map(({ item }) => [item.key, item.cat, item.blockedSince, item.blockedBy]);
  assert.deepEqual(['2026-01-13', '2026-01-14', '2026-02-03', '2026-02-04', '2026-12-08', TODAY].map(blocked), [
    [],
    [['DEMO-102', 'progress', '2026-01-14', ['LEGAL-14']]],
    [['DEMO-104', 'progress', '2026-01-28', ['LEGAL-14']]],
    [],
    [['DEMO-610', 'progress', '2026-12-02', ['LEGAL-14']]],
    [['DEMO-702', 'progress', '2026-12-09', ['LEGAL-14']]],
  ]);
});

test('a task is to do the day before its first day and under way on it', () => {
  const status = (day: string): string | undefined =>
    workOn(day).find((task) => task.item.key === 'DEMO-801')?.item.status;
  assert.deepEqual([status('2027-01-01'), status('2027-01-04')], ['To Do', 'In Progress']);
});

test('AC4: the work of a task and of a milestone began on its first day, and not yet on one to come', () => {
  const { items } = buildPlan(sources({ tasks: workOn(TODAY) }));
  const began = new Map(items.map((item) => [item.key, item.began]));
  assert.deepEqual(
    ['DEMO-101', 'DEMO-102', 'DEMO-702', 'DEMO-801'].map((key) => began.get(key)),
    ['2026-01-12', '2026-01-12', '2026-12-07', null],
  );
  const isUntrue = ({ status, start, began: day }: (typeof items)[number]): boolean =>
    (status === 'To Do' ? null : start) !== day;
  assert.deepEqual(items.filter(isUntrue), []);
});

test("a task's hours are spread over its working days, the first taking what does not divide, none on its person's time off", () => {
  const work = new Map(workOn(TODAY).map((task) => [task.item.key, task.logged]));
  const shape = (key: string): unknown[] => {
    const logged = work.get(key) ?? [];
    return [logged.length, logged[0]?.date, logged.at(-1)?.date, logged[0]?.seconds, logged.at(-1)?.seconds];
  };
  assert.deepEqual(
    [shape('DEMO-108'), shape('DEMO-406')],
    [
      [11, '2026-02-16', '2026-03-02', 20_620, 20_618],
      [10, '2026-07-06', '2026-07-17', 29_160, 29_160],
    ],
  );
});

test('the hand-over before a time off falls on the project started latest by the week before, numbered after its tasks', () => {
  const handed = workOn(TODAY)
    .map(({ item }) => item)
    .filter((item) => item.title === 'Hand-over before time off' && (item.start ?? '') >= '2027-01-01');
  assert.deepEqual(
    handed.map((item) => [item.key, item.assignee, item.start, item.due, item.estimate]),
    [
      ['DEMO-881', 'acct-lee', '2027-01-11', '2027-01-15', 60],
      ['DEMO-882', 'acct-omar', '2027-02-01', '2027-02-05', 48],
      ['DEMO-981', 'acct-theo', '2027-03-01', '2027-03-05', 36],
      ['DEMO-1081', 'acct-nadia', '2027-03-08', '2027-03-12', 60],
      ['DEMO-1181', 'acct-sofia', '2027-04-05', '2027-04-09', 60],
      ['DEMO-1182', 'acct-lee', '2027-04-26', '2027-04-30', 60],
      ['DEMO-1281', 'acct-omar', '2027-05-31', '2027-06-04', 48],
    ],
  );
});

test('a project is ranked through its last day, the latest started first, and left out the day after', () => {
  assert.deepEqual(
    [Object.values(ranksOn('2026-05-26')), Object.values(ranksOn('2026-05-27'))],
    [
      [10, 8, 6, 4, 2, 1],
      [10, 8, 6, 4, 2],
    ],
  );
});
