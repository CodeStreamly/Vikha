// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Which fields of a task kept in Vikha a save changed, and which of them nobody asked for: Vikha changed those itself.
 *
 * @remarks
 * The task as held is compared with the task as written in what the plan says of it, each field by the plan's name. So
 * one that is worked out for the plan alone (the milestone over it, the hours left, since when it is blocked, the day its
 * work began) is told when it changes, whether its history gets a line of it or not. What a field became is read on the
 * plan.
 */
import { canonical, TASK_FIELDS, type GanttItem, type TaskChanging, type TaskField } from '@vikha/domain';
import {
  draftShown,
  goneElsewhere,
  standingOf,
  type KeptLine,
  type OwnTask,
  type TasksHeld,
  type TasksWritten,
} from './ownTasks.ts';
import { START_AFTER_END } from './keptLinks.ts';
import { daysWith, WORK_DAYS } from './sayingDays.ts';
import { sinceBlocked } from './sourcedOwn.ts';
import { milestoneOver } from './taskPlaces.ts';

/** What the plan says of a task beside its form that a change of the task may change. */
const BESIDE = [
  'epic',
  'estimateAt',
  'blockedSince',
  ...WORK_DAYS,
  'agentsBy',
] as const satisfies readonly (keyof GanttItem)[];

/** A field of a task a save may change, by the plan's name for it. */
type PlanField =
  Exclude<TaskField, 'kind' | 'state'> | (typeof BESIDE)[number] | 'type' | 'status' | 'key' | 'blocks' | 'blockedBy';

/** A field of a task that a save changed. */
export interface FieldSaved {
  readonly field: PlanField;
  /** Whether Vikha changed it by itself, whoever saved having asked for other fields. */
  readonly isByVikha: boolean;
}

/** A save of a task: what was held before it, what it kept, and the fields it was asked for. */
export interface Save {
  readonly held: TasksHeld;
  readonly written: TasksWritten;
  readonly asked: TaskChanging['task'];
}

/** The plan's name for a field of the form. */
function nameOf(field: TaskField): PlanField {
  if (field === 'kind') return 'type';
  return field === 'state' ? 'status' : field;
}

/** Every field compared, in the order they are told. */
const COMPARED: readonly PlanField[] = [...TASK_FIELDS.map(nameOf), ...BESIDE];

/** What the plan says of the task, these lines being the last of its history. */
function saidOf(
  held: TasksHeld,
  task: OwnTask,
  lines: readonly KeptLine[],
): Readonly<Partial<Record<PlanField, unknown>>> {
  const { status } = standingOf(held.work, task.draft);
  const { kind, state, ...form } = draftShown(task, status);
  const { estimateAt, agentsBy, made } = task;
  const history = [...held.historyOf(task.key), ...lines];
  const beside = {
    epic: milestoneOver(held, task),
    estimateAt,
    blockedSince: sinceBlocked({ made, history }, status.means),
    ...daysWith({ task, history, means: status.means }),
    agentsBy,
  };
  return { ...form, type: kind, status: state, ...beside };
}

/** The fields that say a key of the task or of one that went along with it, all of them called anew. */
function fieldsOfKeys({ held, written }: Save): PlanField[] {
  const gone = goneElsewhere(held, written);
  const isGone = (one: string): boolean => gone.some(({ key }) => key === one);
  const among = held.links.filter(({ kind, from, to }) => kind === START_AFTER_END && isGone(from) && isGone(to));
  return [
    'key',
    ...(among.some(({ to }) => to === written.about) ? (['blocks'] as const) : []),
    ...(among.some(({ from }) => from === written.about) ? (['blockedBy'] as const) : []),
  ];
}

/** What the save changed of the task it is of, called by this key since: nothing of the tasks that went along. */
export function fieldsSaved(save: Save, now: string): FieldSaved[] {
  const { held, written, asked } = save;
  const isAbout = ({ key }: Pick<OwnTask, 'key'>): boolean => key === written.about;
  const lines = written.lines.filter(isAbout).map(({ change }) => change);
  const said = [
    ...held.tasks.filter(isAbout).map((task) => saidOf(held, task, [])),
    ...written.tasks.filter(isAbout).map((task) => saidOf(held, task, lines)),
  ];
  const changed = COMPARED.filter((field) => new Set(said.map((one) => canonical(one[field]))).size > 1);
  const anew = now === written.about ? [] : fieldsOfKeys(save);
  const named = new Set([
    ...TASK_FIELDS.filter((field) => field in asked).map(nameOf),
    ...WORK_DAYS.filter((day) => day in asked),
  ]);
  return [...new Set([...changed, ...anew])].map((field) => ({ field, isByVikha: !named.has(field) }));
}
