// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Making a task in a project kept in Vikha, and changing one: what is asked is checked against the tasks held at that
 * moment, and what the server alone says of a task (the day its estimate was fixed, who took it off the agents, the days
 * of its work where nobody says them) and the lines of its history are worked out here, never taken from the page.
 *
 * @remarks
 * A change names only the fields it changes, each as it was read. One somebody else changed since is refused, and a
 * change of any other field goes through, so of two people changing two fields both keep theirs; one that already says
 * what is asked is kept with no line, so a change sent again after a lost answer is no conflict. A task
 * sent to another project takes every task under it along.
 *
 * @security every save of a task - judged by the rights to it as it is and as it would be, the tasks under it among
 * them
 */
import {
  canonical,
  EMPTY_TASK,
  isEstimateFixed,
  TASK_FIELDS,
  type TaskAdding,
  type TaskChanging,
  type TaskDraft,
} from '@vikha/domain';
import { askedOver, type AskedOver } from './askedOfTask.ts';
import type { PlanAtHand } from './linkedNow.ts';
import { standingOf, type OwnTask, type TaskLine, type TasksHeld, type TasksWritten } from './ownTasks.ts';
import { withDays } from './sayingDays.ts';
import { settled } from './settlingTasks.ts';
import { signedBy } from './signingChanges.ts';
import { refuseWrong, type Checking } from './taskChecks.ts';
import { linesOf, type ChangeMade } from './taskLines.ts';
import { labelled, refuseMarks } from './taskMarks.ts';
import { allUnder, ownCalled, sightNow, type TaskSight } from './taskPlaces.ts';
import { ranked } from './taskPriorities.ts';
import { TaskRefusedError } from './taskRefusals.ts';
import { refuseNotTheirs, type TaskPlaced } from './taskRights.ts';
import { filled } from './values.ts';
import type { Rights } from './rights.ts';

/** Who saves a task, when, what they see of the plan and what they may change, and the whole plan at hand. */
export interface TaskSaver {
  readonly by: string;
  readonly at: string;
  readonly sight: TaskSight;
  readonly rights: Rights;
  /**
   * Whoever looks at it, for what a link is judged by.
   *
   * @security whoever saves - nothing of it is answered but what `sight` lets through
   */
  readonly plan: PlanAtHand;
}

/** What the task's form is saved by the right to; of a project the person does not see, by the right to any. */
function placedFor({ work }: TasksHeld, draft: TaskDraft, sight: TaskSight): TaskPlaced {
  const { project, assignee } = draft;
  const isOver = standingOf(work, draft).type.level === 'over';
  return { isOver, project: sight.isReached(project) ? project : undefined, assignee };
}

/**
 * The task made under this key.
 *
 * @throws TaskRefusedError naming the field at fault; TaskUnseenError for a project or a task the person does not see;
 *   NotTheirsError for one they may not make.
 */
export function madeTask(
  held: TasksHeld,
  { task: asked, comment, key }: TaskAdding & { readonly key: string },
  { by, at, sight: seen, rights }: TaskSaver,
): TasksWritten {
  const sight = sightNow(held, seen);
  const said = labelled(asked, { tasks: held.tasks, sight });
  const typed: TaskDraft = { ...EMPTY_TASK, ...said };
  const standing = standingOf(held.work, typed);
  const draft = ranked(held.work, typed, standing.type);
  refuseNotTheirs(rights, 'create', placedFor(held, draft, sight));
  refuseMarks(said, standing.type.level);
  refuseWrong(held, { draft, standing, asked: new Set(TASK_FIELDS) }, sight);
  const made = { by, at, comment: reasonOf(comment) };
  const task = settled(
    { key, formerKeys: [], draft, estimateAt: null, beganSaid: null, closed: null, agentsBy: null, made },
    standing,
    made,
  );
  return { about: key, tasks: [task], lines: [] };
}

/** What a making keeps, the task and its links told to be made by this agent for its person, if one did. */
export function madeBy(written: TasksWritten, agent: string | undefined): TasksWritten {
  if (agent === undefined) return written;
  return {
    ...signedBy(written, agent),
    tasks: written.tasks.map((task) => ({ ...task, made: { ...task.made, agent } })),
  };
}

/** Why, as it is kept: null when nothing is said. */
function reasonOf(comment: string | null): string | null {
  return filled(comment?.trim());
}

/** Refuses another level for a task with tasks under it, and another estimate once it is fixed. */
function refuseFixed(held: TasksHeld, task: OwnTask, { draft, standing }: Checking): void {
  const was = standingOf(held.work, task.draft);
  const isOtherLevel = was.type.level !== standing.type.level;
  if (isOtherLevel && allUnder(held.tasks, task.key).length > 0) throw new TaskRefusedError('kind', 'level');
  const { estimateAt } = task;
  const isFixed = isEstimateFixed({ estimate: task.draft.estimate, estimateAt, means: was.status.means });
  if (!isOtherLevel && isFixed && draft.estimate !== task.draft.estimate)
    throw new TaskRefusedError('estimate', 'fixed');
}

/**
 * The task with this key, one kept in Vikha that the person may change and comment on.
 *
 * @throws TaskUnseenError when there is none, or they do not see it; TaskRefusedError for one a tracker keeps;
 *   NotTheirsError for one they may not change.
 */
export function taskToSave(
  held: TasksHeld,
  key: string,
  { sight, rights }: Pick<TaskSaver, 'sight' | 'rights'>,
): OwnTask {
  const task = ownCalled(held, key, sight);
  refuseNotTheirs(rights, 'change', placedFor(held, task.draft, sight));
  return task;
}

/** The tasks under one that went to another project, gone there with it, each of a priority that one works with. */
function goneAlong(held: TasksHeld, before: OwnTask, after: OwnTask): (readonly [OwnTask, OwnTask])[] {
  const { project } = after.draft;
  if (project === before.draft.project) return [];
  return allUnder(held.tasks, before.key).map((task) => {
    const { level } = standingOf(held.work, task.draft).type;
    return [task, { ...task, draft: ranked(held.work, { ...task.draft, project }, { level, was: task.draft }) }];
  });
}

/** A task changed: as it was, as it is to be before the days of its work are said, and the tasks that go along. */
interface Changed extends Pick<AskedOver, 'before' | 'days'> {
  readonly after: OwnTask;
  readonly along: readonly (readonly [OwnTask, OwnTask])[];
}

/** What the change keeps: the tasks and the lines of their histories, nothing when no line is told. */
function writtenOf({ work }: TasksHeld, { before, after, along, days }: Changed, made: ChangeMade): TasksWritten {
  const told = (from: OwnTask, to: OwnTask): TaskLine[] => linesOf({ task: from, work }, { task: to, work }, made);
  const form = told(before.task, after);
  const history = [...before.history, ...form.map(({ change }) => change)];
  const then = { task: after, history, means: standingOf(work, after.draft).status.means };
  const { task, lines: ofDays } = withDays([before, then], days, made);
  const lines = [...form, ...ofDays, ...along.flatMap(([from, to]) => told(from, to))];
  return { about: task.key, tasks: lines.length === 0 ? [] : [task, ...along.map(([, to]) => to)], lines };
}

/**
 * The task changed as asked, with every task that goes along; nothing to keep when it says what it said before.
 *
 * @throws TaskMovedOnError when a field sent changed since it was read; TaskRefusedError naming the field at fault;
 *   TaskUnseenError for a project or a task the person does not see; NotTheirsError for one they may not change.
 */
export function changedTask(
  held: TasksHeld,
  { was, task: typed, comment, key }: TaskChanging & { readonly key: string },
  saver: TaskSaver,
): TasksWritten {
  const { by, at, rights } = saver;
  const sight = sightNow(held, saver.sight);
  const task = taskToSave(held, key, { sight, rights });
  const { before, said, draft: sent, days } = askedOver(held, { was, task: typed, on: task }, sight);
  const standing = standingOf(held.work, sent);
  const draft = ranked(held.work, sent, { level: standing.type.level, was: task.draft });
  const asked = new Set(TASK_FIELDS.filter((field) => canonical(draft[field]) !== canonical(task.draft[field])));
  refuseNotTheirs(rights, 'change', placedFor(held, draft, sight));
  refuseMarks(said, standing.type.level);
  const checking = { draft, standing, asked };
  refuseFixed(held, task, checking);
  refuseWrong(held, checking, sight);
  const after = settled({ ...task, draft }, standing, { by, at });
  const along = goneAlong(held, task, after);
  [task, after, ...along.flat()].forEach(({ draft: each }) => {
    refuseNotTheirs(rights, 'change', placedFor(held, each, sight));
  });
  return writtenOf(held, { before, after, along, days }, { by, at, comment: reasonOf(comment) });
}
