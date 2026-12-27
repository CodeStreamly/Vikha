// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * One Jira item as the chart draws it, from the raw item: type, status, dates, hours, links and date history.
 *
 * @remarks
 * Jira conventions the chart depends on: a milestone is an Epic, and the «<Project> — LOE» epic is a lane with no
 * dates; start is the field the site's shape names and due is duedate; hours are a sub-task's own (estimate and time
 * spent); the «Blocks» link orders work finish-to-start; Blocked counts from the day the status became Blocked and the
 * newest comment says why; a Task labelled `invoice` is a payment, not work. The status names are read through the
 * site's shape (`shape.ts`), and one it does not name by its category.
 */
import {
  roundHalfEven,
  type DateChange,
  type GanttItem,
  type ItemType,
  type StatusCat,
  type TaskStatus,
} from '@vikha/domain';
import { byText, day } from '../../domain/days.ts';
import { adfText, basics, type Basics } from './basics.ts';
import { textIn, type RawFields, type RawHistory, type RawItem } from './raw.ts';
import { USUAL_SHAPE, type TrackerShape } from './shape.ts';

/** The standard fields the chart asks Jira for, besides the site's own. */
const STANDARD_FIELDS: readonly string[] = [
  'summary',
  'issuetype',
  'status',
  'parent',
  'duedate',
  'assignee',
  'labels',
  'issuelinks',
  'created',
  'resolutiondate',
  'timeoriginalestimate',
  'timespent',
  'comment',
  'updated',
  'project',
];

/** Every field the chart asks Jira for: the standard ones, then these of the site's own. */
export function trackerFields(own: readonly string[]): string[] {
  return [...STANDARD_FIELDS, ...own];
}

/** Jira's issue types as the chart's. */
const TYPES: Readonly<Record<string, ItemType>> = {
  Epic: 'epic',
  Story: 'story',
  Task: 'task',
  Bug: 'bug',
  'Sub-task': 'subtask',
  Subtask: 'subtask',
};

/** A status the chart does not know, named by its category. */
const CATEGORY_STATUS: Readonly<Record<string, TaskStatus>> = { indeterminate: 'In Progress', done: 'Done' };

/** Jira's status categories as the chart's. */
const CATEGORIES: Readonly<Record<string, StatusCat>> = { new: 'todo', indeterminate: 'progress', done: 'done' };

/** The history fields that are the chart's dates, by field id or name, on a site whose start date is this field. */
function dateFields(start: string): Readonly<Record<string, 'start' | 'due'>> {
  return { duedate: 'due', [start]: 'start', 'Start date': 'start' };
}

/** The end of an LOE epic's title. */
const LOE_MARK = /\s[—-]\s*LOE\s*$/u;

/** Hours of a number of seconds, to the hundredth. */
function hours(seconds: number | null | undefined): number | null {
  return seconds === null || seconds === undefined ? null : roundHalfEven(seconds / 3600, 2);
}

/** The item's history entries, oldest first. */
function histories(raw: RawItem): RawHistory[] {
  return [...(raw.changelog?.histories ?? [])].sort((a, b) => byText(a.created ?? '', b.created ?? ''));
}

/** A value from a table, only when the table holds it as its own. */
function own<T>(table: Readonly<Record<string, T>>, key: string | undefined): T | undefined {
  return key !== undefined && Object.hasOwn(table, key) ? table[key] : undefined;
}

/** Every change of the start or due date, oldest first. */
function history(raw: RawItem, start: string): DateChange[] {
  const dates = dateFields(start);
  return histories(raw).flatMap((entry) =>
    (entry.items ?? []).flatMap((change): DateChange[] => {
      const field = own(dates, change.fieldId) ?? own(dates, change.field);
      if (field === undefined) return [];
      const by = entry.author?.accountId ?? null;
      return [{ field, from: day(change.from), to: day(change.to), by, at: day(entry.created) }];
    }),
  );
}

/** The day the item last became Blocked, unless a later status change unblocked it. */
function blockedSince(raw: RawItem): string | null {
  let since: string | null = null;
  for (const entry of histories(raw)) {
    for (const change of entry.items ?? []) {
      if (change.field === 'status') since = change.toString === 'Blocked' ? day(entry.created) : null;
    }
  }
  return since;
}

/** The keys at this end of the item's «Blocks» links, sorted: outward those it blocks, inward those that block it. */
function linked(fields: RawFields, end: 'outwardIssue' | 'inwardIssue'): string[] {
  return (fields.issuelinks ?? [])
    .flatMap((link) => {
      const other = link[end];
      return link.type?.name === 'Blocks' && other ? [other.key] : [];
    })
    .sort(byText);
}

/** The chart's status and category. */
function status(found: Basics, statuses: Readonly<Record<string, TaskStatus>>): readonly [TaskStatus, StatusCat] {
  const category = found.category === '' ? 'new' : found.category;
  const name = own(statuses, found.statusName) ?? own(CATEGORY_STATUS, category) ?? 'To Do';
  return [name, own(CATEGORIES, category) ?? 'todo'];
}

/** What a Blocked item says of it: since when, and the newest comment. */
function blocked(item: GanttItem, raw: RawItem): GanttItem {
  const out = { ...item };
  const since = blockedSince(raw);
  if (since) out.blockedSince = since;
  const last = (raw.fields?.comment?.comments ?? []).at(-1);
  if (last !== undefined) out.blockedNote = adfText(last.body);
  return out;
}

/** The marks an item carries beside its fields: LOE, invoice, the items that block it, and since when and why. */
function marks(item: GanttItem, raw: RawItem): GanttItem {
  const out = { ...item };
  const fields = raw.fields ?? {};
  if (item.type === 'epic' && LOE_MARK.test(item.title)) out.loe = true;
  if (fields.labels?.includes('invoice') === true) out.invoice = true;
  const blockers = linked(fields, 'inwardIssue');
  if (blockers.length > 0) out.blockedBy = blockers;
  return item.status === 'Blocked' ? blocked(out, raw) : out;
}

/** The item as the chart draws it; its project and epic are placed later, from the parent chain. */
export function itemOf(raw: RawItem, shape: TrackerShape = USUAL_SHAPE): GanttItem {
  const fields = raw.fields ?? {};
  const found = basics(fields);
  const [name, cat] = status(found, shape.statuses);
  const type = own(TYPES, found.typeName) ?? 'task';
  const isSubtask = type === 'subtask';
  return marks(
    {
      key: raw.key,
      type,
      title: found.summary,
      project: null,
      parent: found.parent,
      epic: null,
      start: day(textIn(fields[shape.fields.start])),
      due: found.due,
      status: name,
      cat,
      assignee: found.assignee,
      estimate: isSubtask ? hours(fields.timeoriginalestimate) : null,
      spent: isSubtask ? hours(fields.timespent) : null,
      blocks: linked(fields, 'outwardIssue'),
      created: day(fields.created),
      closed: cat === 'done' ? day(fields.resolutiondate) : null,
      history: history(raw, shape.fields.start),
      labels: [...(fields.labels ?? [])].sort(byText),
    },
    raw,
  );
}
