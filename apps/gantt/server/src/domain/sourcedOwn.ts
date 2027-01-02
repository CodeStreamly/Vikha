// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The tasks kept in Vikha as the plan reads any task's: in the shape a tracker's come in, each of the project it names.
 *
 * @remarks
 * A task names its people by their ids alone, so whoever is on it stays on the plan once the team's list lets them go,
 * under what else is known of them, else under the id. What a task blocks is said by the links kept in Vikha alone
 * (`plannedLinks.ts`).
 */
import {
  drawnMeaning,
  drawnType,
  type FieldChange,
  type GanttItem,
  type IsoDate,
  type TaskChange,
  type WorkMeaning,
  type WorkPriorities,
} from '@vikha/domain';
import { dayOf } from './days.ts';
import { ownBeginning } from './daysOfWork.ts';
import type { RankedWork } from './keptWork.ts';
import { draftShown, standingOf, type KeptLine, type OwnTasks, type OwnTaskTold, type Standing } from './ownTasks.ts';
import type { SourcedItem, SourcedTask, TaskPerson } from './tasks.ts';

/** Since when a task of this history is blocked; undefined while its status means anything else. */
export function sinceBlocked(
  { made, history }: Pick<OwnTaskTold, 'made' | 'history'>,
  means: WorkMeaning,
): IsoDate | undefined {
  if (means !== 'blocked') return undefined;
  const since = history.findLast((line) => line.field === 'status' && line.fromMeans !== 'blocked');
  return dayOf(since?.at ?? made.at);
}

/** Since when it is blocked and by what; nothing while its status means anything else. */
function blocked(task: OwnTaskTold, { status }: Standing): Partial<GanttItem> {
  const blockedSince = sinceBlocked(task, status.means);
  return blockedSince === undefined ? {} : { blockedSince, blockedNote: task.draft.blockedNote };
}

/**
 * Whether the line reads as a change: one of a status that came to mean something else under the name it had says it
 * became itself, and is kept only for the day.
 */
function isSaid({ from, to, fromMeans, toMeans }: Pick<FieldChange, 'from' | 'to' | 'fromMeans' | 'toMeans'>): boolean {
  return from !== to || fromMeans === toMeans;
}

/** The changes that read as changes; one of a link always does, and keeps where its other task stood, by which it is cut for its reader. */
function saidOf(history: readonly KeptLine[]): TaskChange[] {
  return history.filter((line) => isSaid(line));
}

/** Where a task stands, and what its priority is among. */
interface Placed extends Standing, Pick<WorkPriorities, 'priorities'> {}

/** What the workspace calls the priority; null for one it never renamed, and for none. */
function priorityNamed(priorities: WorkPriorities['priorities'], priority: string | null): string | null {
  return priorities.find(({ id }) => id === priority)?.name ?? null;
}

/** What a task of Vikha's alone says beside what any task does. */
function keptFields(
  task: OwnTaskTold,
  { type, status, priorities }: Placed,
): Partial<GanttItem> & Pick<GanttItem, 'labels'> {
  const { draft, estimateAt, agentsBy, comments } = task;
  const { kind, state, priority, labels, description, owner, notBefore, notAfter, criteria, repo, components } = draft;
  return {
    ...{ kind, kindName: type.name, state, statusName: status.name, column: drawnMeaning(status.means).column },
    ...{ priority, priorityName: priorityNamed(priorities, priority), labels },
    ...{ description, comments: [...comments], owner, notBefore, notAfter, estimateAt },
    ...{ remaining: draftShown(task, status).remaining, criteria, repo, components },
    ...{ ai: draft.ai, agents: draft.agents, agentsBy },
  };
}

/** The task as the chart draws it, its milestone not yet known. */
function itemOf(task: OwnTaskTold, standing: Placed): SourcedItem {
  const { type, status } = standing;
  const { title, project, parent, start, due, assignee, estimate } = task.draft;
  const drawn = drawnMeaning(status.means);
  return {
    ...keptFields(task, standing),
    ...{ key: task.key, type: drawnType(type.id, type.level), title, project, parent, epic: null, start, due },
    ...{ status: drawn.status, cat: drawn.cat, assignee, estimate, spent: null, blocks: [] },
    ...{ created: dayOf(task.made.at), closed: task.closed, history: saidOf(task.history), made: task.made },
    ...blocked(task, standing),
    ...(task.formerKeys.length === 0 ? {} : { formerKeys: [...task.formerKeys] }),
  };
}

/** Whom the task is given to and who answers for it, by what it knows of them: their ids. */
function peopleOf({ draft: { assignee, owner } }: OwnTaskTold): TaskPerson[] {
  return [assignee, owner].filter((id) => id !== null).map((id) => ({ id, name: id }));
}

/** Where the task stands in the lists. */
function placedIn(work: RankedWork, { draft }: OwnTaskTold): Placed {
  return { ...standingOf(work, draft), priorities: work.priorities };
}

/** Each task as the plan is built from it. */
export function sourcedOwn({ tasks, work }: Omit<OwnTasks, 'links'>): SourcedTask[] {
  return tasks.map((task) => {
    const standing = placedIn(work, task);
    return {
      ...{ item: itemOf(task, standing), project: null, people: peopleOf(task), logged: [] },
      beginning: ownBeginning(task, standing.status.means),
      ...(task.draft.project === null ? {} : { keptIn: task.draft.project }),
    };
  });
}

/** When any of these tasks last changed; empty when there is none. */
export function lastChanged({ tasks }: Omit<OwnTasks, 'links'>): string {
  return (
    tasks
      .map(({ changedAt }) => changedAt)
      .toSorted()
      .at(-1) ?? ''
  );
}
