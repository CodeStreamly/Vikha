// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Tasks to find, for the tests of the search: a plain one of the site, a plan of them, and what the search answers by
 * their keys.
 *
 * @remarks
 * The defaults are pinned by `test/smoke/findingFactories.test.ts`.
 */
import {
  USUAL_PRIORITIES,
  USUAL_WORK,
  type GanttItem,
  type GanttPlan,
  type ItemComment,
  type TaskLink,
} from '@vikha/domain';
import type { TaskAsk } from '../src/domain/taskAsk.ts';
import { tasksFound } from '../src/domain/tasksFound.ts';
import { makeTrackedLink } from './links.ts';
import { makeEmptyPlan, makeMilestone } from './planning.ts';

/** «Checkout» of the site under this key, kept in Vikha: to be started, of the usual priority, nobody's, made on 1 Nov 2026. */
export const makeFindable = (key: string, over: Partial<GanttItem> = {}): GanttItem => ({
  ...makeMilestone({ key, title: 'Checkout', type: 'task', status: 'To Do', cat: 'todo', labels: null }),
  ...{ kind: 'task', state: 'todo', priority: 'normal' },
  ...over,
});

/** A comment of pm-1 in these words. */
export const makeWritten = (text: string): ItemComment => ({
  ...{ id: 'said-1', at: '2026-12-01T09:00', by: 'pm-1' },
  text,
});

/** The links a tracker keeps of these tasks: each waits for the end of what blocks it. */
const linksOf = (items: readonly GanttItem[]): TaskLink[] =>
  items.flatMap(({ key: from, blockedBy = [] }) => blockedBy.map((to) => makeTrackedLink(from, to)));

/** A plan with Dana and Omar, the usual statuses, types and priorities, and these tasks, linked as they are blocked. */
export const makeSearched = (items: GanttItem[], over: Partial<GanttPlan> = {}): GanttPlan =>
  makeEmptyPlan({
    items,
    links: linksOf(items),
    work: { ...USUAL_WORK, ...USUAL_PRIORITIES },
    people: [
      { id: 'dev-1', name: 'Dana Reed', short: 'DR', norm: 40 },
      { id: 'pm-1', name: 'Omar Lind', short: 'OL', norm: 40 },
    ],
    ...over,
  });

/**
 * Two tasks of the site, the first blocked by the other and by a task of the pier; that one is hidden from whoever sees
 * the site alone, and it alone says «mooring», has the label «Quay» and is under «Opening».
 */
export function makeTwoSites(): GanttPlan {
  const hidden: Partial<GanttItem> = { project: 'pier', epic: 'PIER-1', labels: ['Quay'] };
  return makeSearched(
    [
      makeFindable('HARB-1', { blockedBy: ['PIER-2', 'HARB-2'], assignee: 'dev-1' }),
      makeFindable('HARB-2', { title: 'Cart of the checkout' }),
      makeMilestone({ key: 'PIER-1', title: 'Opening', project: 'pier' }),
      makeFindable('PIER-2', { ...hidden, comments: [makeWritten('The mooring of the checkout')] }),
    ],
    { projects: ['site', 'pier'].map((id) => ({ id, name: `Acme ${id}`, priority: 1, team: [] })) },
  );
}

/** So many tasks like those of a team at work: a title of a usual length, a status of its own, a label and a person, one in five waiting. */
export const makeUsual = (count: number): GanttItem[] =>
  Array.from({ length: count }, (_, at) =>
    makeFindable(`HARB-${String(at + 100)}`, {
      ...{ title: 'Checkout: a card is charged once however often it is sent', labels: ['Client feedback'] },
      ...{ status: 'In Review', statusName: 'Design review', cat: 'progress', assignee: 'dev-1' },
      ...(at % 5 === 4 ? { blockedBy: [`HARB-${String(at + 99)}`] } : {}),
    }),
  );

/** The keys of the first fifty tasks this ask finds in the plan, in their order. */
export function keysFound(plan: GanttPlan, ask: TaskAsk): string[] {
  return tasksFound(plan, ask, { skip: 0, limit: 50 }).tasks.map(({ item }) => item.key);
}
