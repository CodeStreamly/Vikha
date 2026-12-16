// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The plan GanttApp draws, built from raw Jira items and the other sources the caller read.
 *
 * @remarks
 * An item's project is its field «Project», else its parent chain's; its epic is the nearest epic up the chain. Only
 * items with a project are drawn; a link to an item not drawn is dropped. Projects come by priority, 10 first, then by
 * name. Hours logged are every worklog of the last 26 weeks on the drawn items, by its author, on the day it started.
 * Nothing here reads the network, the disk or the clock: the same input always gives the same plan.
 */
import { roundHalfEven, type GanttItem, type GanttPlan, type GanttProject, type Worklog } from '@vikha/domain';
import { addDays, byKeys, byText, day } from './days.ts';
import { itemOf } from './items.ts';
import { people, timeOff } from './people.ts';
import type { RawItem } from './raw.ts';
import type { Team } from './team.ts';
import type { TimeOff } from './timeOff.ts';
import { filled } from './values.ts';

/** Everything a plan is built from, read by the caller. */
export interface Sources {
  readonly items: readonly RawItem[];
  readonly team: Team;
  readonly timeOff: readonly TimeOff[];
  /** Project name to priority, 1 to 10, from Confluence. */
  readonly priorities: Readonly<Record<string, number>>;
  readonly today: string;
  /** When Jira was pulled, `2026-12-03T19:40` in the team's time. */
  readonly asOf: string;
  /** `<site>/browse/`, from ATLASSIAN_SITE; empty without it. */
  readonly jiraBase: string;
}

/** How far back hours logged are shown, in days (26 weeks). */
const WORKLOG_DAYS = 26 * 7;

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

/** The project named on the item itself, or null. */
function projectName(raw: RawItem | undefined): string | null {
  return raw?.fields?.customfield_10044?.value ?? null;
}

/** The project and epic an item takes from itself or its parent chain. */
function walk(
  key: string,
  seen: ReadonlySet<string>,
  found: ReadonlyMap<string, readonly [RawItem, GanttItem]>,
): readonly [string | null, string | null] {
  const pair = found.get(key);
  if (pair === undefined || seen.has(key)) return [null, null];
  const [raw, item] = pair;
  const own = projectName(raw);
  if (item.type === 'epic') return [own, key];
  const [upProject, upEpic] = item.parent ? walk(item.parent, new Set([...seen, key]), found) : [null, null];
  return [filled(own) ?? upProject, upEpic];
}

/** Each item with its project and epic; returns the items and the projects' names by id. */
function placed(raws: readonly RawItem[]): readonly [Map<string, GanttItem>, Map<string, string>] {
  const found = new Map(raws.map((raw) => [raw.key, [raw, itemOf(raw)] as const]));
  const items = new Map<string, GanttItem>();
  const names = new Map<string, string>();
  for (const [key, [, item]] of found) {
    const [project, epic] = walk(key, new Set(), found);
    items.set(key, { ...item, project: project ? slug(project) : null, epic: epic === key ? null : epic });
    if (project) names.set(slug(project), project);
  }
  for (const item of items.values()) item.blocks = item.blocks.filter((other) => items.has(other));
  return [items, names];
}

/** An item's key in Jira's order: the number after the dash counts, so 9 comes before 10. */
function keyOrder(item: GanttItem): readonly [string, number] {
  const [prefix = '', number = ''] = item.key.split(/-(.*)/su);
  return [prefix, /^\d+$/u.test(number) ? Number(number) : 0];
}

/** One entry per worklog on the drawn items since 26 weeks ago, by day, key and person. */
function worklogs(src: Sources, keys: ReadonlySet<string>): Worklog[] {
  const since = addDays(src.today, -WORKLOG_DAYS);
  const out = src.items
    .filter((raw) => keys.has(raw.key))
    .flatMap((raw) =>
      (raw.worklogs ?? []).flatMap((log): Worklog[] => {
        const person = filled(log.author?.accountId);
        const date = filled(day(log.started));
        const seconds = log.timeSpentSeconds ?? 0;
        if (person === null || date === null || date < since || seconds <= 0) return [];
        return [{ person, date, hours: roundHalfEven(seconds / 3600, 2), key: raw.key }];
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
  const rank = (name: string): number => (Object.hasOwn(priorities, name) ? (priorities[name] ?? 0) : 0);
  return [...names].sort(byKeys(([, name]) => [-rank(name), name])).map(([id, name]) => ({
    id,
    name,
    priority: rank(name),
    team: [...new Set(items.flatMap((it) => (it.project === id && it.assignee ? [it.assignee] : [])))].sort(byText),
  }));
}

/** The plan without payments (they are attached by the caller) and without the page's own index. */
export function buildPlan(src: Sources): GanttPlan {
  const [items, names] = placed(src.items);
  const all = [...items.values()];
  const everyone = people(src.team, src.items);
  const days = [
    ...all.flatMap((it) => it.history.flatMap((h) => (h.at ? [h.at] : []))),
    ...all.flatMap((it) => (it.created ? [it.created] : [])),
  ];
  const drawn = all.filter((it) => it.project);
  return {
    today: src.today,
    asOf: src.asOf,
    historyStart: days.length > 0 ? days.reduce((a, b) => (b < a ? b : a)) : src.today,
    jiraBase: src.jiraBase,
    people: everyone,
    timeOff: timeOff(src.team, everyone, src.timeOff),
    projects: projects(names, all, src.priorities),
    items: drawn.sort(byKeys(keyOrder)),
    worklogs: worklogs(src, new Set(drawn.map((it) => it.key))),
  };
}
