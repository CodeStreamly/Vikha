// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Test data of the tasks kept in Vikha: a task of «Harbor» as held, the tasks a change is made to and who makes it.
 *
 * @remarks
 * The defaults are pinned by `test/smoke/taskFactories.test.ts`.
 */
import {
  drawnMeaning,
  EMPTY_TASK,
  type FieldChange,
  type MemberAccess,
  type TaskAdding,
  type TaskChanging,
  type TaskDraft,
  type WorkMeaning,
} from '@vikha/domain';
import type { CommentSaid } from '../src/application/ports.ts';
import { USUAL_KEPT, type KeptWork } from '../src/domain/keptWork.ts';
import type { OwnTask, OwnTaskTold, TasksHeld } from '../src/domain/ownTasks.ts';
import { taskToSave, type TaskSaver } from '../src/domain/savingTasks.ts';
import type { ChangeMade } from '../src/domain/taskLines.ts';
import type { TaskSight } from '../src/domain/taskPlaces.ts';
import type { Rights } from '../src/domain/rights.ts';
import { makeRights } from './rights.ts';

/** The minute every save of these tests is made at. */
export const NOW = '2026-12-03T14:05';

/** «Checkout» of «Harbor», not started, any of its form said otherwise; of the usual priority where its type has one. */
export const makeHarborDraft = (over: Partial<TaskDraft> = {}): TaskDraft => ({
  ...{ ...EMPTY_TASK, title: 'Checkout', kind: 'task', state: 'todo', project: 'harbor' },
  priority: over.kind === 'epic' || over.kind === 'subtask' ? null : 'normal',
  ...over,
});

/** A blocked task of «Harbor» that says all a form can, whatever its level. */
export const makeWholeDraft = (over: Partial<TaskDraft> = {}): TaskDraft => ({
  ...{ title: 'Pay by card', project: 'harbor', kind: 'task', state: 'blocked', blockedNote: 'No contract yet' },
  ...{ priority: 'high', labels: ['Launch'] },
  ...{ assignee: 'dev-1', owner: 'pm-1', parent: null, components: ['till'] },
  ...{ estimate: 12, remaining: 5, notAfter: '2027-01-29', due: '2027-01-15', start: '2027-01-11' },
  ...{ notBefore: '2027-01-04', repo: 'acme/harbor', criteria: ['A card is charged'], description: 'Both cards' },
  ...{ agents: false, ai: true },
  ...over,
});

/** The task as held under this key, made by pm-1 on 1 Dec 2026. */
export function makeOwnTask(key: string, draft: Partial<TaskDraft> = {}, over: Partial<OwnTask> = {}): OwnTask {
  return {
    key,
    formerKeys: [],
    draft: makeHarborDraft(draft),
    ...{ estimateAt: null, beganSaid: null, closed: null, agentsBy: null },
    made: { by: 'pm-1', at: '2026-12-01T09:00', comment: null },
    ...over,
  };
}

/** The task told whole, with nothing done to it and nothing said on it. */
export function makeTold(task: OwnTask, over: Partial<OwnTaskTold> = {}): OwnTaskTold {
  return { ...task, history: [], comments: [], changedAt: task.made.at, ...over };
}

/** A milestone, a task under it and a sub-task under that, all of «Harbor». */
export function makeFamily(): OwnTask[] {
  return [
    makeOwnTask('ACME-1', { kind: 'epic', title: 'Launch' }),
    makeOwnTask('ACME-2', { parent: 'ACME-1' }),
    makeOwnTask('ACME-3', { kind: 'subtask', title: 'Form', parent: 'ACME-2' }),
  ];
}

/**
 * These tasks with no link and the usual lists, or any of them others, «Harbor» and «Pier» kept in Vikha, nothing done
 * to any of them.
 */
export function makeHeldTasks(tasks: readonly OwnTask[] = makeFamily(), work: Partial<KeptWork> = {}): TasksHeld {
  const projects = new Map(['harbor', 'pier'].map((id) => [id, null]));
  const links = { links: [], linkGone: () => undefined };
  return { tasks, ...links, work: { ...USUAL_KEPT, ...work }, projects, historyOf: () => [] };
}

/** One who sees everything but what is named here, each task under another key than ACME's a tracker's. */
export function makeSight(hidden: readonly string[] = []): TaskSight {
  const isSeen = (named: string | null): boolean => named !== null && !hidden.includes(named);
  const isElsewhere = (key: string): boolean => isSeen(key) && !key.startsWith('ACME-');
  const isWhole = ({ project }: { readonly project: string | null }): boolean => isSeen(project);
  return { isSeen, isElsewhere, isReached: isSeen, isWhole, people: new Set(['pm-1', 'dev-1']) };
}

/** A member as they come, who may change the tasks and only see the plan. */
export const TASKS_ALONE: MemberAccess = {};

/** A member who may change the plan and only see the tasks. */
export const PLAN_ALONE: MemberAccess = { areas: { chart: 'edit', tasks: 'view' } };

/** pm-1 saving now, seeing everything but what is named here, with a manager's rights unless others are said. */
export const makeTaskSaver = (hidden: readonly string[] = [], rights: Rights = makeRights()): TaskSaver => ({
  by: 'pm-1',
  at: NOW,
  sight: makeSight(hidden),
  rights,
  plan: { items: [], links: [] },
});

/** A change by pm-1 now, for no reason said. */
export const makeChangeMade = (over: Partial<ChangeMade> = {}): ChangeMade => ({
  by: 'pm-1',
  at: NOW,
  comment: null,
  ...over,
});

/** The line of a move between the usual statuses of these meanings, by pm-1 now unless another minute is said. */
export function makeMoved(fromMeans: WorkMeaning, toMeans: WorkMeaning, at = NOW): FieldChange {
  const [from, to] = [drawnMeaning(fromMeans).status, drawnMeaning(toMeans).status];
  return { field: 'status', from, to, fromMeans, toMeans, ...makeChangeMade({ at }) };
}

/** «Checkout» of «Harbor» asked for, any of it said otherwise. */
export function makeTaskAdding(over: Partial<TaskAdding['task']> = {}, comment: string | null = null): TaskAdding {
  return { task: { title: 'Checkout', project: 'harbor', kind: 'task', state: 'todo', ...over }, comment };
}

/** The same, asked for under an id of its making, as the page sends it. */
export const makeAskedOnce = (): TaskAdding & { readonly id: string } => ({
  ...makeTaskAdding(),
  id: '6f1c7a52-3d0e-4b8e-9a41-2c5b7d9e0f13',
});

/** «Hi» said by pm-1 on the first task now, any of it said otherwise. */
export const makeSaid = (over: Partial<CommentSaid> = {}): CommentSaid => ({
  ...{ key: 'ACME-1', text: 'Hi', to: undefined },
  ...{ by: 'pm-1', at: NOW },
  find: (held) => taskToSave(held, over.key ?? 'ACME-1', makeTaskSaver()),
  ...over,
});

/** These fields asked to change from what they were. */
export function makeTaskChanging(
  was: TaskChanging['was'],
  task: TaskChanging['task'],
  comment: string | null = null,
): TaskChanging {
  return { was, task, comment };
}
