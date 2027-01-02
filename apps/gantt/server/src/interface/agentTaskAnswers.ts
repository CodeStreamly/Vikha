// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What an agent is answered with of the tasks: of a save the task whole or, in short, what it kept and no more, of a read
 * the task whole or the parts it names, of a search a line for each task found.
 *
 * @remarks
 * An agent pays for every character it reads, so a short answer tells again nothing it sent and nothing it did not ask
 * for. Every field goes by its name on the plan and with its value there, as its person sees it: a status and a type by
 * the chart's word, a priority by its id, beside each what the workspace calls it where that is another word. A line of a
 * search, read by the dozen, says the status and the type once each, in the words the workspace uses, which a filter and
 * a change take as they are.
 */
import type { GanttItem } from '@vikha/domain';
import { z } from 'zod';
import type { TaskCommented, TaskKept, TaskRead, TaskSaved } from '../application/ownTasks.ts';
import { answersTo, called } from '../domain/entriesSaid.ts';
import type { FieldSaved } from '../domain/fieldsSaved.ts';
import { calledOrClosed, linkInWords } from '../domain/linksOfTask.ts';
import { isFieldSent } from '../domain/seenItems.ts';
import type { TaskFound, TasksFound } from '../domain/tasksFound.ts';

/** The way a save is answered: with what it kept alone, or with the task whole, as when none is said. */
const WAY = z.enum(['short', 'whole']).default('whole');

/** What an agent is told of both ways, the short answer being of this. */
const waysOf = (short: string): string => `short: ${short}; whole: the task with all that is kept of it`;

/** How the agent asks a tool that saves to answer, by what the tool does. */
export const ANSWER = {
  made: WAY.describe(waysOf('its key, title, status and parent, and in linked the links made, alone')),
  changed: WAY.describe(
    waysOf(
      'its key, title and status, in changed what each field that changed is now, a description or criteria only as ' +
        'changed, in byVikha those Vikha changed by itself, and in linked the links made and those gone',
    ),
  ),
  commented: WAY.describe(
    waysOf(
      'the key and the title of the task, the id and the time of the comment, and in to the first comment of the thread it answers in, null when it starts one',
    ),
  ),
};

/** The day from which a save is answered in short without being asked to. */
export const SHORT_FROM = '2027-01-17';

/** What each tool that saves says of the short answer. */
export const ASK_SHORT = `Ask for answer «short»; from ${SHORT_FROM} it comes without asking.`;

/** What a save is answered with, whichever way it is asked for. */
export type SaveTold = Readonly<Record<z.infer<typeof WAY>, unknown>>;

/** The parts of a task that grow with its life, which an agent may ask for one by one. */
export const PARTS = ['description', 'criteria', 'comments', 'history'] as const satisfies readonly (keyof GanttItem)[];

/** A part of a task an agent may ask for. */
type Part = (typeof PARTS)[number];

/** Said of a long text that changed, in place of it. */
const CHANGED = 'changed';

/** The fields that say what the workspace calls a task's status, its type and its priority. */
const NAMED = { status: 'statusName', type: 'kindName', priority: 'priorityName' } as const;

/**
 * What the workspace calls the task's status, its type or its priority; null when that is the plan's own word.
 *
 * @remarks
 * A status it never renamed goes by the name it came with, which is the chart's word no more once it means another.
 */
function calledBy(item: GanttItem, field: keyof typeof NAMED): string | null {
  const { state, status } = item;
  const name = item[NAMED[field]] ?? null;
  if (field !== 'status' || name !== null || state === undefined) return name;
  const entry = { id: state, name };
  return answersTo(entry, status) ? null : called(entry);
}

/** The status, the type or the priority of the task as the plan says it, and as the workspace calls it where that is another word. */
function standing(item: GanttItem, field: keyof typeof NAMED): Partial<GanttItem> {
  const name = calledBy(item, field);
  return { [field]: item[field], ...(name === null ? {} : { [NAMED[field]]: name }) };
}

/** What the field is now: null for nothing, and of a long text that it changed. */
function fieldNow(item: GanttItem, field: FieldSaved['field']): Readonly<Record<string, unknown>> {
  if (field === 'status' || field === 'type' || field === 'priority') return standing(item, field);
  const now = item[field] ?? null;
  const isLong = field === 'description' || field === 'criteria';
  return { [field]: isLong && now !== null ? CHANGED : now };
}

/** What a save did with links, in short: each one made with its id and as a line of its two tasks, and the ids of those gone. */
function linkedInShort(linked: TaskKept['linked']): { readonly linked?: unknown } {
  const { made = [], removed = [] } = linked ?? {};
  if (made.length + removed.length === 0) return {};
  return { linked: { made: made.map((link) => ({ id: link.id, link: linkInWords(link) })), removed } };
}

/** The task saved, each way: in short as it is told there, and the changes of its links by the way asked for. */
function savedTold({ item, linked }: TaskKept, short: object): SaveTold {
  return { short: { task: short, ...linkedInShort(linked) }, whole: { task: item, ...(linked && { linked }) } };
}

/** The task made, each way: in short the key it was given, what it is called, its status and what it stands under. */
export function madeTold(kept: TaskKept): SaveTold {
  const { key, title, parent } = kept.item;
  return savedTold(kept, { key, title, ...standing(kept.item, 'status'), parent });
}

/**
 * The task changed, each way: in short its key, title and status, and what each field that changed is now, those Vikha
 * changed by itself named; a field its reader is not sent by then is left out.
 */
export function changedTold({ item, fields, linked }: TaskSaved): SaveTold {
  const { key, title } = item;
  const sent = fields.filter(({ field }) => isFieldSent(item, field));
  const changed = Object.fromEntries(sent.flatMap(({ field }) => Object.entries(fieldNow(item, field))));
  const byVikha = sent.filter(({ isByVikha }) => isByVikha).map(({ field }) => field);
  const marked = byVikha.length === 0 ? {} : { byVikha };
  return savedTold(
    { item, ...(linked && { linked }) },
    { key, title, ...standing(item, 'status'), changed, ...marked },
  );
}

/** The comment kept, each way: in short which it is, when it was said and the thread it answers in, and the task it is on. */
export function commentTold({ item, comment }: TaskCommented): SaveTold {
  const { key, title } = item;
  return { short: { task: { key, title }, comment }, whole: { task: item } };
}

/** How many entries the part has: a text is one, and one with nothing in it has none. */
function entriesIn(part: string | readonly unknown[] | null): number {
  if (part === null) return 0;
  return typeof part === 'string' ? 1 : part.length;
}

/**
 * The task and its links, with these parts of it alone and how much there is of each of the others Vikha reads; whole when
 * none is named.
 */
export function readTold({ item, links }: TaskRead, named: readonly Part[]): unknown {
  if (named.length === 0) return { task: item, links };
  const left = PARTS.filter((part) => !named.includes(part));
  const leftOut = left.flatMap((part) => {
    const kept = item[part];
    return kept === undefined ? [] : [[part, entriesIn(kept)] as const];
  });
  const isLeft = (field: string): boolean => left.some((part) => part === field);
  const task = Object.fromEntries(Object.entries(item).filter(([field]) => !isLeft(field)));
  return { task, links, leftOut: Object.fromEntries(leftOut) };
}

/** A task found in one line: what it does not have is left out. */
function lineOf({ item, doneBy, waitsOn }: TaskFound): unknown {
  const { key, title, status, type, labels } = item;
  return {
    ...{ key, title, status: calledBy(item, 'status') ?? status, type: calledBy(item, 'type') ?? type },
    ...(labels === null || labels.length === 0 ? {} : { labels }),
    ...(doneBy === null ? {} : { assigneeName: doneBy }),
    ...(waitsOn.length === 0 ? {} : { waitsOn: waitsOn.map(calledOrClosed) }),
  };
}

/** Why no task is found: the words that are in none, else that none is all that is asked. */
function whyNothing(missing: readonly string[]): string {
  const why =
    missing.length === 0 ? 'fits all that is asked' : `holds ${missing.map((word) => `«${word}»`).join(', ')}`;
  return `Nothing is found: no task that may be seen ${why}`;
}

/** The tasks found: how many there are, how to ask for the next ones, what was not known, and a line for each. */
export function foundTold({ total, next, tasks, unknown, missing }: TasksFound): unknown {
  return {
    total,
    ...(next === null ? {} : { next: { skip: next } }),
    ...(unknown.length === 0 ? {} : { unknown }),
    ...(total === 0 ? { nothing: whyNothing(missing) } : {}),
    tasks: tasks.map(lineOf),
  };
}
