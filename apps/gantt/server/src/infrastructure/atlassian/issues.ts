// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * One Jira item as the chart draws it, from the raw item: type, status, dates, hours, links and date history.
 *
 * @remarks
 * Jira conventions the chart depends on: a milestone is an Epic, and the «<Project> — LOE» epic is a lane with no
 * dates; start and due are customfield_10015 and duedate; hours are a sub-task's own (estimate and time spent); the
 * «Blocks» link orders work finish-to-start; Blocked counts from the day the status became Blocked and the newest
 * comment says why; a Task labelled `invoice` is a payment, not work. Our review steps (Ready For QA, In Testing) are
 * the chart's «In Review».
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
import type { RawFields, RawHistory, RawItem } from './raw.ts';

/** The field «Project». */
const F_PROJECT = 'customfield_10044';

/** The field «Start date». */
const F_START = 'customfield_10015';

/** Every field the chart asks Jira for. */
export const JIRA_FIELDS: readonly string[] = [
  'summary',
  'issuetype',
  'status',
  'parent',
  F_PROJECT,
  F_START,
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
];

/** Jira's issue types as the chart's. */
const TYPES: Readonly<Record<string, ItemType>> = {
  Epic: 'epic',
  Story: 'story',
  Task: 'task',
  Bug: 'bug',
  'Sub-task': 'subtask',
  Subtask: 'subtask',
};

/** Jira's status names as the chart's. */
const STATUSES: Readonly<Record<string, TaskStatus>> = {
  'To Do': 'To Do',
  'In Progress': 'In Progress',
  'Ready For QA': 'In Review',
  'In Testing': 'In Review',
  'In Review': 'In Review',
  Blocked: 'Blocked',
  Done: 'Done',
  Canceled: 'Canceled',
  Cancelled: 'Canceled',
};

/** A status the chart does not know, named by its category. */
const CATEGORY_STATUS: Readonly<Record<string, TaskStatus>> = { indeterminate: 'In Progress', done: 'Done' };

/** Jira's status categories as the chart's. */
const CATEGORIES: Readonly<Record<string, StatusCat>> = { new: 'todo', indeterminate: 'progress', done: 'done' };

/** The history fields that are the chart's dates, by field id or name. */
const DATE_FIELDS: Readonly<Record<string, 'start' | 'due'>> = {
  duedate: 'due',
  [F_START]: 'start',
  'Start date': 'start',
};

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
function history(raw: RawItem): DateChange[] {
  return histories(raw).flatMap((entry) =>
    (entry.items ?? []).flatMap((change): DateChange[] => {
      const field = own(DATE_FIELDS, change.fieldId ?? '') ?? own(DATE_FIELDS, change.field ?? '');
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

/** The keys this item blocks (an outward «Blocks» link), sorted. */
function blocks(fields: RawFields): string[] {
  return (fields.issuelinks ?? [])
    .flatMap((link) => (link.type?.name === 'Blocks' && link.outwardIssue ? [link.outwardIssue.key] : []))
    .sort(byText);
}

/** The chart's status and category. */
function status(found: Basics): readonly [TaskStatus, StatusCat] {
  const category = found.category === '' ? 'new' : found.category;
  const name = own(STATUSES, found.statusName) ?? own(CATEGORY_STATUS, category) ?? 'To Do';
  return [name, own(CATEGORIES, category) ?? 'todo'];
}

/** What blocks a Blocked item: since when, and the newest comment. */
function blocked(item: GanttItem, raw: RawItem): GanttItem {
  const out = { ...item };
  const since = blockedSince(raw);
  if (since) out.blockedSince = since;
  const last = (raw.fields?.comment?.comments ?? []).at(-1);
  if (last !== undefined) out.blockedNote = adfText(last.body);
  return out;
}

/** The marks an item carries beside its fields: LOE, invoice, and what blocks it. */
function marks(item: GanttItem, raw: RawItem): GanttItem {
  const out = { ...item };
  if (item.type === 'epic' && LOE_MARK.test(item.title)) out.loe = true;
  if (item.labels.includes('invoice')) out.invoice = true;
  return item.status === 'Blocked' ? blocked(out, raw) : out;
}

/** The item as the chart draws it; its project and epic are placed later, from the parent chain. */
export function itemOf(raw: RawItem): GanttItem {
  const fields = raw.fields ?? {};
  const found = basics(fields);
  const [name, cat] = status(found);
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
      start: day(fields.customfield_10015),
      due: found.due,
      status: name,
      cat,
      assignee: found.assignee,
      estimate: isSubtask ? hours(fields.timeoriginalestimate) : null,
      spent: isSubtask ? hours(fields.timespent) : null,
      blocks: blocks(fields),
      created: day(fields.created),
      closed: cat === 'done' ? day(fields.resolutiondate) : null,
      history: history(raw),
      labels: [...(fields.labels ?? [])].sort(byText),
    },
    raw,
  );
}
