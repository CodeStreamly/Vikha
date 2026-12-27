// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The rules of a task's form: what is wrong with a draft, what of it is kept, which fields a change differs in, and what
 * the chart draws a status and a type as.
 *
 * @remarks
 * They read what a status means and what level a type stands on, never what either is called; which type it is only
 * chooses its drawing. They are the design system's `GanttItems`. What only the plan tells (the task it stands under,
 * the statuses there are) is checked where the task is kept.
 */
import { canonical } from './canonical.ts';
import type { ItemType, StatusCat, TaskStatus } from './plan.ts';
import type { KeptTask, TaskDraft, TaskField, TaskPriority } from './task.ts';
import { isLabelLong, labelsKept } from './taskLabels.ts';
import type { WorkLevel, WorkMeaning } from './work.ts';

/** The fields of a task's form, in the order its history tells a change of several. */
export const TASK_FIELDS = [
  'title',
  'project',
  'kind',
  'parent',
  'state',
  'blockedNote',
  'priority',
  'labels',
  'assignee',
  'owner',
  'start',
  'due',
  'notBefore',
  'notAfter',
  'estimate',
  'remaining',
  'blocks',
  'ai',
  'description',
  'criteria',
  'repo',
  'components',
  'agents',
] as const satisfies readonly TaskField[];

/** The priorities a task may have, the first one first. */
export const TASK_PRIORITIES = ['high', 'normal', 'low'] as const satisfies readonly TaskPriority[];

/** The priority of a task nobody chose one for. */
export const USUAL_PRIORITY: TaskPriority = 'normal';

/** A form nothing is said in yet. */
export const EMPTY_TASK: TaskDraft = {
  ...{ title: '', project: null, kind: '', state: '', parent: null, blockedNote: null },
  ...{ priority: null, labels: null },
  ...{ assignee: null, owner: null, start: null, due: null, notBefore: null, notAfter: null },
  ...{ estimate: null, remaining: null, blocks: [], ai: null, description: null },
  ...{ criteria: null, repo: null, components: null, agents: null },
};

/** What can be wrong with a field of the form by itself. */
export type TaskWrong = 'empty' | 'beforeStart' | 'beforeNotBefore' | 'number' | 'self' | 'long';

/** What is wrong with a draft, by field; nothing when it may be kept. */
export type TaskProblem = Partial<Record<TaskField, TaskWrong>>;

/** How the chart draws a status: by what it means. */
export interface MeaningDrawn {
  readonly status: TaskStatus;
  readonly cat: StatusCat;
  readonly column: NonNullable<KeptTask['column']> | null;
}

/** How each meaning is drawn. */
const DRAWN: Readonly<Record<WorkMeaning, MeaningDrawn>> = {
  backlog: { status: 'To Do', cat: 'todo', column: 'backlog' },
  todo: { status: 'To Do', cat: 'todo', column: null },
  progress: { status: 'In Progress', cat: 'progress', column: null },
  review: { status: 'In Review', cat: 'progress', column: null },
  waiting: { status: 'In Progress', cat: 'progress', column: 'waiting' },
  blocked: { status: 'Blocked', cat: 'progress', column: null },
  done: { status: 'Done', cat: 'done', column: null },
  canceled: { status: 'Canceled', cat: 'done', column: null },
};

/** The types every workspace starts with, by their ids: the chart has a drawing of each. */
const ITEM_TYPES: readonly ItemType[] = ['epic', 'story', 'task', 'bug', 'subtask'];

/** How a type of a workspace's own is drawn, by its level. */
const TYPES: Readonly<Record<WorkLevel, ItemType>> = { over: 'epic', task: 'task', sub: 'subtask' };

/** What the chart draws a status that means this as: its status, its category and its column. */
export function drawnMeaning(means: WorkMeaning): MeaningDrawn {
  return DRAWN[means];
}

/** The type of this id every workspace started with; none for one of a workspace's own. */
function startingType(kind: string): ItemType | undefined {
  return ITEM_TYPES.find((type) => type === kind);
}

/** What the chart draws a type as: one every workspace started with as itself, whatever it is called, any other by its level. */
export function drawnType(kind: string, level: WorkLevel): ItemType {
  return startingType(kind) ?? TYPES[level];
}

/** Whether these hours are no number of them. */
function isNoHours(hours: number | null): boolean {
  return hours !== null && !(hours >= 0);
}

/** Whether the later of two days is before the earlier; not while either is missing. */
function isBefore(later: string | null, earlier: string | null): boolean {
  return later !== null && earlier !== null && later < earlier;
}

/** What is wrong with the draft of a task of this level, by field; `key` is the task's own, null for one to make. */
export function taskProblems(draft: TaskDraft, level: WorkLevel, key: string | null): TaskProblem {
  const wrong: readonly (readonly [TaskField, TaskWrong, boolean])[] = [
    ['title', 'empty', draft.title.trim() === ''],
    ['project', 'empty', draft.project === null],
    ['parent', 'empty', level === 'sub' && draft.parent === null],
    ['due', 'beforeStart', isBefore(draft.due, draft.start)],
    ['notAfter', 'beforeNotBefore', isBefore(draft.notAfter, draft.notBefore)],
    ['estimate', 'number', isNoHours(draft.estimate)],
    ['remaining', 'number', isNoHours(draft.remaining)],
    ['blocks', 'self', key !== null && draft.blocks.includes(key)],
    ['labels', 'long', level === 'task' && draft.labels?.some(isLabelLong) === true],
  ];
  return Object.fromEntries(wrong.filter(([, , isWrong]) => isWrong).map(([field, why]) => [field, why]));
}

/** Words as they are kept: trimmed, null for none. */
function words(said: string | null): string | null {
  const trimmed = (said ?? '').trim();
  return trimmed === '' ? null : trimmed;
}

/** Entries as they are kept: each trimmed, the empty ones left out, null for none. */
function entries(said: readonly string[] | null): string[] | null {
  const kept = (said ?? []).flatMap((entry) => words(entry) ?? []);
  return kept.length === 0 ? null : kept;
}

/** What only a task of its own level keeps. */
function ofLevel(draft: TaskDraft, level: WorkLevel): Partial<TaskDraft> {
  if (level === 'over') return { owner: draft.owner, parent: null, ai: null };
  if (level === 'sub') return { estimate: draft.estimate, remaining: draft.remaining };
  return {
    priority: draft.priority ?? USUAL_PRIORITY,
    labels: labelsKept(draft.labels),
    criteria: entries(draft.criteria),
    repo: words(draft.repo),
    components: entries(draft.components),
    agents: draft.agents,
  };
}

/** What only some levels keep, kept by none. */
const OF_LEVELS = {
  ...{ priority: null, labels: null, owner: null, estimate: null, remaining: null },
  ...{ criteria: null, repo: null, components: null, agents: null },
} as const;

/** The draft as it is kept: its words trimmed, what its level or its status has no place for left out. */
export function taskKept(draft: TaskDraft, level: WorkLevel, means: WorkMeaning): TaskDraft {
  return {
    ...draft,
    ...OF_LEVELS,
    title: draft.title.trim(),
    blockedNote: means === 'blocked' ? words(draft.blockedNote) : null,
    blocks: [...new Set(draft.blocks)],
    description: words(draft.description),
    ...ofLevel(draft, level),
  };
}

/** The fields the two say differently, in the order a history tells them. */
export function taskChanged(was: TaskDraft, now: TaskDraft): TaskField[] {
  return TASK_FIELDS.filter((field) => canonical(was[field]) !== canonical(now[field]));
}

/** An estimate, as far as whether it is fixed reads it. */
interface Estimated {
  readonly estimate: number | null;
  readonly estimateAt: string | null;
  readonly means: WorkMeaning;
}

/** Whether work in a status of this meaning has not started. */
export function isBeforeStart(means: WorkMeaning): boolean {
  return drawnMeaning(means).cat === 'todo';
}

/** Whether the estimate changes no more: work started with it, and only the hours left change from then on. */
export function isEstimateFixed({ estimate, estimateAt, means }: Estimated): boolean {
  return estimateAt !== null || (estimate !== null && !isBeforeStart(means));
}

/**
 * The hours left: as said, else the estimate less the hours spent once it is fixed, to a tenth; null before that.
 */
export function hoursLeft(
  task: Estimated & { readonly remaining: number | null; readonly spent: number | null },
): number | null {
  if (task.remaining !== null) return task.remaining;
  if (!isEstimateFixed(task)) return null;
  return Math.max(0, Math.round(((task.estimate ?? 0) - (task.spent ?? 0)) * 10) / 10);
}
