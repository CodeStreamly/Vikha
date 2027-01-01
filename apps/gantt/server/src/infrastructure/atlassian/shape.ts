// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * How a Jira site is shaped: which custom fields hold an item's project and start date, and what its statuses mean on the chart.
 *
 * @remarks
 * A workspace keeps its own; the usual ones below are what a new workspace starts from. The site's own list of statuses
 * is no setting: a pull reads it (`reading.ts`), and the cache keeps it.
 *
 * The status an item stands in means what the site's shape says of its name, else what its category does.
 *
 * A history names a status by what it was called that day and says no category. Such a name means what the workspace's
 * match says, else what a usual name does; else the site's own list tells the category, by the status's id and then by
 * its name, where every status of that name is of one category; else, where the item stands in a status of that very name,
 * the category of that one. A name nothing tells of counts as one nobody began in.
 * Jira does not say that a change's `from` and `to` are ids of statuses, so one that is none falls back to the name.
 */
import type { StatusCat, TaskStatus, WorkMeaning } from '@vikha/domain';
import type { KeptWay, TrackerFields, TrackerSettings } from '../../domain/workspace.ts';
import { own, type Basics } from './basics.ts';

/** A status as the site lists it: what it is called now, and its category, `new`, `indeterminate` or `done`. */
interface ListedStatus {
  readonly name: string;
  readonly category: string;
}

/** The statuses the site lists, by their ids: whole numbers, so they are told in one order whatever the site's was. */
export type ListedStatuses = Readonly<Record<string, ListedStatus>>;

/** The fields and the status names of one Jira site. */
export interface TrackerShape {
  readonly fields: TrackerFields;
  readonly statuses: Readonly<Record<string, TaskStatus>>;
  /** What a project is there; when nobody said it, the site's tasks tell it (`reading.ts`). */
  readonly way?: KeptWay | undefined;
  /** What tells a status only the histories name; absent before a pull read it. */
  readonly listed?: ListedStatuses | undefined;
}

/** The usual shape: «Project» and «Start date» as custom fields, review steps read as «In Review». */
export const USUAL_SHAPE: TrackerShape = {
  fields: { project: 'customfield_10044', start: 'customfield_10015' },
  statuses: {
    'To Do': 'To Do',
    'In Progress': 'In Progress',
    'Ready For QA': 'In Review',
    'In Testing': 'In Review',
    'In Review': 'In Review',
    Blocked: 'Blocked',
    Done: 'Done',
    Canceled: 'Canceled',
    Cancelled: 'Canceled',
  },
};

/** The shape a workspace's tracker settings give, the usual one where they say nothing. */
export function shapeOf(tracker: TrackerSettings): TrackerShape {
  const { fields, statuses, way } = tracker;
  return { fields: fields ?? USUAL_SHAPE.fields, statuses: statuses ?? USUAL_SHAPE.statuses, way };
}

/** A status the chart does not know, named by its category. */
const CATEGORY_STATUS: Readonly<Record<string, TaskStatus>> = { indeterminate: 'In Progress', done: 'Done' };

/** Jira's status categories as the chart's. */
const CATEGORIES: Readonly<Record<string, StatusCat>> = { new: 'todo', indeterminate: 'progress', done: 'done' };

/** What each status of the chart means. */
const MEANS: Readonly<Record<TaskStatus, WorkMeaning>> = {
  'To Do': 'todo',
  'In Progress': 'progress',
  'In Review': 'review',
  Blocked: 'blocked',
  Done: 'done',
  Canceled: 'canceled',
};

/**
 * The chart's status and category of the status the item stands in.
 *
 * @knownIssue defect - a status the company matched as finished is counted as open while the site's own category of it
 * is not the finished one (VH-970)
 */
export function statusNow(
  { statusName, category }: Basics,
  { statuses }: TrackerShape,
): readonly [TaskStatus, StatusCat] {
  const name = own(statuses, statusName) ?? own(CATEGORY_STATUS, category) ?? 'To Do';
  return [name, own(CATEGORIES, category) ?? 'todo'];
}

/** A status as a change of a history names it. */
interface Named {
  readonly id: string | null | undefined;
  readonly name: string | null | undefined;
}

/** The category of every status the site lists by this name; none when there is none, or they differ. */
function categoryCalled(name: Named['name'], listed: ListedStatuses): string | undefined {
  const found = new Set(Object.values(listed).flatMap((one) => (one.name === name ? [one.category] : [])));
  return found.size === 1 ? [...found][0] : undefined;
}

/** The category of a status of the past: the one listed, else the item's own now where it stands in that very name. */
function categoryOf({ id, name }: Named, { statusName, category }: Basics, listed: ListedStatuses): string | undefined {
  const told = own(listed, id)?.category ?? categoryCalled(name, listed);
  return told ?? (name === statusName ? category : undefined);
}

/** What the status the item stands in means. */
export function meansNow(found: Basics, shape: TrackerShape): WorkMeaning {
  return MEANS[statusNow(found, shape)[0]];
}

/** What a status of the past meant, of an item that stands where these basics say. */
export function meantBy(named: Named, found: Basics, { statuses, listed = {} }: TrackerShape): WorkMeaning {
  const known = own(statuses, named.name) ?? own(USUAL_SHAPE.statuses, named.name);
  return MEANS[known ?? own(CATEGORY_STATUS, categoryOf(named, found, listed)) ?? 'To Do'];
}
