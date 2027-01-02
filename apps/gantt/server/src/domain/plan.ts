// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The plan GanttApp draws, built from the tasks of the task source and the other sources the caller read.
 *
 * @remarks
 * An item's project is the one the task names (`projects.ts`), else its parent chain's; its epic is the nearest epic up the chain. Only
 * items with a project are drawn, and a project a person made is there with none. What an item blocks and what blocks it
 * are read from the links (`plannedLinks.ts`). Projects come by priority, 10 first, then by name. Hours logged are every worklog on the drawn items, however
 * long ago, by its author, on the day it started: earned value counts every task done since its work began, so its
 * actual hours must count as far back. The day the work of an item began is counted here, from everything read of it, so
 * it is the same day for every reader, whatever of the item is left out for them.
 * Nothing here reads the network, the disk or the clock: the same input always gives the same plan.
 */
import {
  roundHalfEven,
  type GanttItem,
  type GanttPlan,
  type GanttProject,
  type IsoDate,
  type Worklog,
} from '@vikha/domain';
import { byKeys, byText } from './days.ts';
import { daysAway, people } from './people.ts';
import type { KeptLink } from './keptLinks.ts';
import { historyStartOf } from './planDates.ts';
import { plannedLinks, withBlockers } from './plannedLinks.ts';
import { projectOf, type KnownProject } from './projects.ts';
import { projectShown } from './projectShown.ts';
import { keyOrder } from './taskPrefix.ts';
import { beganBy, type SourcedTask } from './tasks.ts';
import type { Team } from './team.ts';

/** Everything a plan is built from, read by the caller. */
export interface Sources {
  readonly tasks: readonly SourcedTask[];
  /** The links kept in Vikha, in the order they were made; what a tracker keeps is said by its tasks. */
  readonly links: readonly KeptLink[];
  readonly team: Team;
  /** The projects the workspace knows, so a renamed one stays itself; none when it keeps none. */
  readonly known?: readonly KnownProject[];
  /** Project name to priority, 1 to 10, from the priorities page. */
  readonly priorities: Readonly<Record<string, number>>;
  readonly today: string;
  /** When the task source was pulled, `2026-12-03T19:40` in the team's time. */
  readonly asOf: string;
  /** The address a task's key is appended to, to open it in its source; empty when there is none. */
  readonly taskUrlBase: string;
}

/** A task and the project it names itself. */
interface Found {
  readonly task: SourcedTask;
  readonly own: KnownProject | null;
}

/** The project and epic an item takes from itself or its parent chain. */
function walk(
  key: string,
  seen: ReadonlySet<string>,
  found: ReadonlyMap<string, Found>,
): readonly [KnownProject | null, string | null] {
  const at = found.get(key);
  if (at === undefined || seen.has(key)) return [null, null];
  const { item } = at.task;
  if (item.type === 'epic') return [at.own, key];
  const [upProject, upEpic] = item.parent ? walk(item.parent, new Set([...seen, key]), found) : [null, null];
  return [at.own ?? upProject, upEpic];
}

/** Whether a person made the project in Vikha, kept there or together with the tracker's, rather than a task naming it. */
function isMade({ own, log }: KnownProject): boolean {
  return own !== undefined || log?.[0]?.action === 'project.add';
}

/** The hours logged on a task that say whose they are and of which day. */
function hoursOf({ item, logged }: SourcedTask): Worklog[] {
  return logged.flatMap(({ person, date, seconds }): Worklog[] => {
    if (person === null || date === null || seconds <= 0) return [];
    return [{ person, date, hours: roundHalfEven(seconds / 3600, 2), key: item.key }];
  });
}

/** The first day hours were logged on the task, those of a day after this one left out; null for none. */
function firstHoursOf(task: SourcedTask, today: IsoDate): IsoDate | null {
  const [first = null] = hoursOf(task)
    .map(({ date }) => date)
    .filter((date) => date <= today)
    .sort();
  return first;
}

/** Each item with its project and epic and the day its work began; returns the items and the projects by id. */
function placed({ tasks, known = [], today }: Sources): readonly [Map<string, GanttItem>, Map<string, KnownProject>] {
  const own = projectOf(known);
  const found = new Map(tasks.map((task) => [task.item.key, { task, own: own(task) }]));
  const items = new Map<string, GanttItem>();
  const named = new Map(known.filter(isMade).map((project) => [project.id, project]));
  for (const [key, { task }] of found) {
    const [project, epic] = walk(key, new Set(), found);
    const placed = { project: project?.id ?? null, epic: epic === key ? null : epic };
    items.set(key, {
      ...task.item,
      ...placed,
      began: beganBy(task.beginning, firstHoursOf(task, today), task.item.closed),
    });
    if (project) named.set(project.id, project);
  }
  return [items, named];
}

/** One entry per worklog on the drawn items, by day, key and person. */
function worklogs(src: Sources, keys: ReadonlySet<string>): Worklog[] {
  const out = src.tasks.filter((task) => keys.has(task.item.key)).flatMap(hoursOf);
  return out.sort(byKeys((w) => [w.date, w.key, w.person]));
}

/** The projects with their priority, by the name now or else a former one, and their team; 10 first, then by name. */
function projects(
  named: ReadonlyMap<string, KnownProject>,
  items: readonly GanttItem[],
  priorities: Sources['priorities'],
): GanttProject[] {
  const ranks = new Map(Object.entries(priorities));
  const rank = ({ name, formerNames }: KnownProject): number =>
    [name, ...formerNames.map((former) => former.name)].map((one) => ranks.get(one)).find((one) => one !== undefined) ??
    0;
  return [...named.values()].sort(byKeys((project) => [-rank(project), project.name])).map((project) => ({
    ...projectShown(project),
    priority: rank(project),
    team: [...new Set(items.flatMap((it) => (it.project === project.id && it.assignee ? [it.assignee] : [])))].sort(
      byText,
    ),
  }));
}

/** The plan without payments (they are attached by the caller) and without the page's own index. */
export function buildPlan(src: Sources): GanttPlan {
  const [items, named] = placed(src);
  const everyone = people(src.team, src.tasks);
  const drawn = [...items.values()].filter((it) => it.project).sort(byKeys(({ key }) => keyOrder(key)));
  const keys = new Set(drawn.map(({ key }) => key));
  const links = plannedLinks(src.links, src.tasks, keys);
  return {
    today: src.today,
    asOf: src.asOf,
    historyStart: historyStartOf(drawn, src.today),
    taskUrlBase: src.taskUrlBase,
    people: everyone,
    timeOff: daysAway(src.team, everyone),
    projects: projects(named, drawn, src.priorities),
    items: withBlockers(drawn, links),
    links,
    worklogs: worklogs(src, keys),
  };
}
