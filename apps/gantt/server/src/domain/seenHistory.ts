// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The history of a task as somebody may see it: a line of what it stands under, blocks or belongs to names only what
 * they see.
 *
 * @security one who sees only some projects - a key or a project they do not see is left out of a line, which still
 *   says who changed it and when
 */
import type { FieldChange, GanttItem, TaskChange, TaskValue } from '@vikha/domain';

/** Tells whether what a line names is seen. */
type Seen = (named: string) => boolean;

/** The value of a line without the keys or the project not seen. */
function valueAmong(value: TaskValue, isSeen: Seen): TaskValue {
  if (Array.isArray(value)) return value.filter(isSeen);
  return typeof value === 'string' && !isSeen(value) ? null : value;
}

/** Fields whose lines name a task or a project; a day names nothing. */
type Naming = readonly FieldChange['field'][];

/** Whether the line is of one of these fields. */
function isOf(line: TaskChange, fields: Naming): line is FieldChange {
  return fields.some((field) => field === line.field);
}

/** The line with only what is seen named in it, when it is of one of these fields. */
function lineAmong(line: TaskChange, fields: Naming, isSeen: Seen): TaskChange {
  if (!isOf(line, fields)) return line;
  const { from, to, ...rest } = line;
  return { ...rest, from: valueAmong(from, isSeen), to: valueAmong(to, isSeen) };
}

/** The lines, those of these fields naming only what is seen. */
function among(history: readonly TaskChange[], fields: Naming, isSeen: Seen): TaskChange[] {
  return history.map((line) => lineAmong(line, fields, isSeen));
}

/** The history with only the tasks of these keys named in it. */
export function historyOfTasks(history: readonly TaskChange[], keys: ReadonlySet<string>): TaskChange[] {
  return among(history, ['epic', 'parent', 'blocks'], (key) => keys.has(key));
}

/** The tasks with only these projects named in their histories. */
export function toldInProjects(items: readonly GanttItem[], isSeen: Seen): GanttItem[] {
  return items.map((item) => ({ ...item, history: among(item.history, ['project'], isSeen) }));
}
