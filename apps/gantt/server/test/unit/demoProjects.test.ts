// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The demo studio's projects: numbered by their start, each shown from its first day, its milestones and tasks laid
 * out from the pools, each task given to a person of its role, each milestone ending with the PM's invoice task.
 *
 * @remarks
 * The studio's timeline is fixed by its seeds and the catalog pins Faker, so the first project's first milestone is
 * the invented data itself, asserted as it is; the rule it follows is named in its title.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { projectsUntil } from '../../src/infrastructure/demo/projects.ts';
import { studioFile } from '../../src/infrastructure/demo/sources.ts';

test("the first milestone's tasks start a step apart within it, are estimated from the pool at the studio's effort, and end with its invoice", () => {
  const discovery = projectsUntil('2026-01-12')[0]?.milestones[0];
  assert.deepEqual(
    [
      [discovery?.key, discovery?.title, discovery?.start, discovery?.due],
      discovery?.tasks.map((task) => [task.key, task.start, task.due, task.estimate, task.hours, task.isInvoice]),
      discovery?.tasks.at(-1)?.title,
    ],
    [
      ['DEMO-101', 'Discovery', '2026-01-12', '2026-02-03'],
      [
        ['DEMO-102', '2026-01-12', '2026-01-22', 25, 24, false],
        ['DEMO-103', '2026-01-19', '2026-01-29', 35, 29, false],
        ['DEMO-104', '2026-01-26', '2026-02-03', 15, 15, false],
        ['DEMO-105', '2026-02-03', '2026-02-03', 1, 1, true],
      ],
      'Send the invoice for Discovery',
    ],
  );
});

test("a milestone's tasks each last two steps of its days over its tasks and one more, the last cut at its end", () => {
  const launch = projectsUntil('2026-01-12')[0]?.milestones[3];
  assert.deepEqual(
    [launch?.key, launch?.start, launch?.due, launch?.tasks.map((task) => [task.key, task.start, task.due])],
    [
      'DEMO-118',
      '2026-05-11',
      '2026-05-26',
      [
        ['DEMO-119', '2026-05-11', '2026-05-21'],
        ['DEMO-120', '2026-05-18', '2026-05-26'],
        ['DEMO-121', '2026-05-26', '2026-05-26'],
      ],
    ],
  );
});

test("every task goes to a person of the role its pool names, and every invoice to the PM's seat", () => {
  const roles = new Map(studioFile().people.map(([id, , , , role]) => [id, role]));
  const wrong = projectsUntil('2027-12-17').flatMap((project) =>
    project.milestones.flatMap((milestone, at) =>
      milestone.tasks.filter(
        (task, index) => roles.get(task.assignee) !== (project.kind[1][at]?.[2][index]?.[1] ?? 'pm'),
      ),
    ),
  );
  assert.deepEqual(wrong, []);
});

test('every task starts and ends on a working day within its milestone', () => {
  const outside = projectsUntil('2027-12-17').flatMap((project) =>
    project.milestones.flatMap((milestone) =>
      milestone.tasks
        .filter((task) => task.start < milestone.start || task.due < task.start || task.due > milestone.due)
        .map((task) => task.key),
    ),
  );
  const weekend = projectsUntil('2027-12-17')
    .flatMap((project) => project.milestones.flatMap((milestone) => milestone.tasks))
    .filter((task) => [task.start, task.due].some((day) => [0, 6].includes(new Date(day).getUTCDay())))
    .map((task) => task.key);
  assert.deepEqual([outside, weekend], [[], []]);
});

test('a project is shown from its first day on, not the day before, and numbered by its start', () => {
  const numbers = (day: string): number[] => projectsUntil(day).map((project) => project.number);
  assert.deepEqual(
    [numbers('2026-12-06'), numbers('2026-12-07')],
    [
      [1, 2, 3, 4, 5, 6],
      [1, 2, 3, 4, 5, 6, 7],
    ],
  );
});
