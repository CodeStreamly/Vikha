// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The plan GanttApp draws, built from the tasks of the task source and the other sources the caller read.
 *
 * @remarks
 * An item's project is the one the task names, else its parent chain's; its epic is the nearest epic up the chain. Only
 * items with a project are drawn. What an item blocks is named only among the items read; what blocks it (`blockedBy`)
 * comes from those same links, and from the source's word on the item itself for a blocker not read, kept by its key
 * alone. Projects come by priority, 10 first, then by name. Hours logged are every worklog on the drawn items, however
 * long ago, by its author, on the day it started: earned value counts every task done since its work began, so its
 * actual hours must count as far back.
 * Nothing here reads the network, the disk or the clock: the same input always gives the same plan.
 */
import { roundHalfEven, type GanttItem, type GanttPlan, type GanttProject, type Worklog } from '@vikha/domain';
import { byKeys, byText } from './days.ts';
import { people, timeOff } from './people.ts';
import { historyStartOf } from './planDates.ts';
import type { SourcedTask } from './tasks.ts';
import type { Team } from './team.ts';
import type { TimeOff } from './timeOff.ts';
import { filled } from './values.ts';

/** Everything a plan is built from, read by the caller. */
export interface Sources {
  readonly tasks: readonly SourcedTask[];
  readonly team: Team;
  readonly timeOff: readonly TimeOff[];
  /** Project name to priority, 1 to 10, from the priorities page. */
  readonly priorities: Readonly<Record<string, number>>;
  readonly today: string;
  /** When the task source was pulled, `2026-12-03T19:40` in the team's time. */
  readonly asOf: string;
  /** The address a task's key is appended to, to open it in its source; empty when there is none. */
  readonly taskUrlBase: string;
}

/**
 * The project's id in the page's address: «Acme — Website» is `acmewebsite`.
 *
 * @remarks
 * Letters and digits only: the design system reads the address with `#/<view>/<[a-z0-9]+>`, so a «-» would lose the
 * project.
 */
export function slug(name: string): string {
  return filled(name.toLowerCase().replace(/[^a-z0-9]+/g, '')) ?? 'none';
}

/** The project and epic an item takes from itself or its parent chain. */
function walk(
  key: string,
  seen: ReadonlySet<string>,
  found: ReadonlyMap<string, SourcedTask>,
): readonly [string | null, string | null] {
  const task = found.get(key);
  if (task === undefined || seen.has(key)) return [null, null];
  const { item, project: own } = task;
  if (item.type === 'epic') return [own, key];
  const [upProject, upEpic] = item.parent ? walk(item.parent, new Set([...seen, key]), found) : [null, null];
  return [filled(own) ?? upProject, upEpic];
}

/** Each item with its project and epic; returns the items and the projects' names by id. */
function placed(tasks: readonly SourcedTask[]): readonly [Map<string, GanttItem>, Map<string, string>] {
  const found = new Map(tasks.map((task) => [task.item.key, task]));
  const items = new Map<string, GanttItem>();
  const names = new Map<string, string>();
  for (const [key, { item }] of found) {
    const [project, epic] = walk(key, new Set(), found);
    items.set(key, { ...item, project: project ? slug(project) : null, epic: epic === key ? null : epic });
    if (project) names.set(slug(project), project);
  }
  for (const item of items.values()) item.blocks = item.blocks.filter((other) => items.has(other));
  return [items, names];
}

/** The items, each naming those that block it: every item read whose links hold it, and those not read its source names. */
function withBlockers(items: ReadonlyMap<string, GanttItem>): GanttItem[] {
  const links = [...items.values()].flatMap(({ key, blocks }) => blocks.map((held) => ({ held, key })));
  const byHeld = Map.groupBy(links, ({ held }) => held);
  return [...items.values()].map(({ blockedBy: told = [], ...item }) => {
    const read = (byHeld.get(item.key) ?? []).map(({ key }) => key);
    const blockers = new Set([...told.filter((key) => !items.has(key)), ...read]);
    return blockers.size === 0 ? item : { ...item, blockedBy: [...blockers].sort(byText) };
  });
}

/** An item's key in its source's order: the number after the dash counts, so 9 comes before 10. */
function keyOrder(item: GanttItem): readonly [string, number] {
  const [prefix = '', number = ''] = item.key.split(/-(.*)/su);
  return [prefix, /^\d+$/u.test(number) ? Number(number) : 0];
}

/** One entry per worklog on the drawn items, by day, key and person. */
function worklogs(src: Sources, keys: ReadonlySet<string>): Worklog[] {
  const out = src.tasks
    .filter((task) => keys.has(task.item.key))
    .flatMap((task) =>
      task.logged.flatMap(({ person, date, seconds }): Worklog[] => {
        if (person === null || date === null || seconds <= 0) return [];
        return [{ person, date, hours: roundHalfEven(seconds / 3600, 2), key: task.item.key }];
      }),
    );
  return out.sort(byKeys((w) => [w.date, w.key, w.person]));
}

/** The projects with their priority and team, 10 first, then by name. */
function projects(
  names: ReadonlyMap<string, string>,
  items: readonly GanttItem[],
  priorities: Sources['priorities'],
): GanttProject[] {
  const ranks = new Map(Object.entries(priorities));
  const rank = (name: string): number => ranks.get(name) ?? 0;
  return [...names].sort(byKeys(([, name]) => [-rank(name), name])).map(([id, name]) => ({
    id,
    name,
    priority: rank(name),
    team: [...new Set(items.flatMap((it) => (it.project === id && it.assignee ? [it.assignee] : [])))].sort(byText),
  }));
}

/** The plan without payments (they are attached by the caller) and without the page's own index. */
export function buildPlan(src: Sources): GanttPlan {
  const [items, names] = placed(src.tasks);
  const all = withBlockers(items);
  const everyone = people(src.team, src.tasks);
  const drawn = all.filter((it) => it.project);
  return {
    today: src.today,
    asOf: src.asOf,
    historyStart: historyStartOf(drawn, src.today),
    taskUrlBase: src.taskUrlBase,
    people: everyone,
    timeOff: timeOff(src.team, everyone, src.timeOff),
    projects: projects(names, all, src.priorities),
    items: drawn.sort(byKeys(keyOrder)),
    worklogs: worklogs(src, new Set(drawn.map((it) => it.key))),
  };
}
