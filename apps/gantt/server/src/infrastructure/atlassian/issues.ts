// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * One Jira item as the chart draws it, from the raw item: type, status, dates, hours, links and date history;
 * and how its work began, as its moves between statuses tell.
 *
 * @remarks
 * Jira conventions the chart depends on: a milestone is an Epic, and the «<Project> — LOE» epic is a lane with no
 * dates; start is the field the site's shape names and due is duedate; hours are a sub-task's own (estimate and time
 * spent); the «Blocks» link orders work finish-to-start; Blocked counts from the day the status came to mean so and the
 * newest comment says why; a Task labelled `invoice` is a payment, not work. What a status means: `shape.ts`.
 */
import { roundHalfEven, type DateChange, type IsoDate, type ItemType, type StatusMove } from '@vikha/domain';
import { byText, day } from '../../domain/days.ts';
import type { Beginning, SourcedItem } from '../../domain/tasks.ts';
import { adfText, basics, histories, own } from './basics.ts';
import { textIn, type RawFields, type RawHistory, type RawItem } from './raw.ts';
import { meansNow, meantBy, statusNow, USUAL_SHAPE, type TrackerShape } from './shape.ts';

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

/** The keys at this end of the item's «Blocks» links, sorted: outward those it blocks, inward those that block it. */
function linked(fields: RawFields, end: 'outwardIssue' | 'inwardIssue'): string[] {
  return (fields.issuelinks ?? [])
    .flatMap((link) => {
      const other = link[end];
      return link.type?.name === 'Blocks' && other ? [other.key] : [];
    })
    .sort(byText);
}

/** A change of the item's status: its day, null where Jira says none, and what both statuses meant. */
interface StatusChange extends Omit<StatusMove, 'on'> {
  readonly on: IsoDate | null;
}

/** The changes of status in one entry of the history. */
function changedIn({ items = [] }: RawHistory): NonNullable<RawHistory['items']> {
  return items.filter(({ field }) => field === 'status');
}

/** Every change of the item's status, oldest first; the last came to the one it stands in, whatever it was called then. */
function changesOf(raw: RawItem, shape: TrackerShape): StatusChange[] {
  const found = basics(raw.fields ?? {});
  const changes = histories(raw).flatMap((entry) =>
    changedIn(entry).map(({ from, fromString, to, toString }) => ({
      on: day(entry.created),
      from: meantBy({ id: from, name: fromString }, found, shape),
      to: meantBy({ id: to, name: toString }, found, shape),
    })),
  );
  return changes.map((change, at) => (at === changes.length - 1 ? { ...change, to: meansNow(found, shape) } : change));
}

/** The day the item, blocked now, last came to a status that means so from one that does not; null when none is told. */
function blockedSince(raw: RawItem, shape: TrackerShape): IsoDate | null {
  return changesOf(raw, shape).findLast(({ from }) => from !== 'blocked')?.on ?? null;
}

/** What a Blocked item says of it: since when, and the newest comment. */
function blocked(item: SourcedItem, raw: RawItem, shape: TrackerShape): SourcedItem {
  const out = { ...item };
  const since = blockedSince(raw, shape);
  if (since) out.blockedSince = since;
  const last = (raw.fields?.comment?.comments ?? []).at(-1);
  if (last !== undefined) out.blockedNote = adfText(last.body);
  return out;
}

/** The marks an item carries beside its fields: LOE, invoice, the items that block it, and since when and why. */
function marks(item: SourcedItem, raw: RawItem, shape: TrackerShape): SourcedItem {
  const out = { ...item };
  const fields = raw.fields ?? {};
  if (item.type === 'epic' && LOE_MARK.test(item.title)) out.loe = true;
  if (fields.labels?.includes('invoice') === true) out.invoice = true;
  const blockers = linked(fields, 'inwardIssue');
  if (blockers.length > 0) out.blockedBy = blockers;
  return item.status === 'Blocked' ? blocked(out, raw, shape) : out;
}

/** The item as the chart draws it; its project and epic are placed later, from the parent chain. */
export function itemOf(raw: RawItem, shape: TrackerShape = USUAL_SHAPE): SourcedItem {
  const fields = raw.fields ?? {};
  const found = basics(fields);
  const [name, cat] = statusNow(found, shape);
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
    shape,
  );
}

/** How the work of the item began: what it was made as and its moves; nobody says a day of it in Jira. */
export function beginningOf(raw: RawItem, shape: TrackerShape): Beginning {
  const changes = changesOf(raw, shape);
  return {
    made: day(raw.fields?.created),
    madeAs: changes[0]?.from ?? meansNow(basics(raw.fields ?? {}), shape),
    moves: changes.flatMap(({ on, from, to }) => (on === null ? [] : [{ on, from, to }])),
    said: null,
  };
}
