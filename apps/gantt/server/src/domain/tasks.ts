// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A task as a task source gives it, already in Vikha's words: the item the chart draws, and what the plan reads beside.
 *
 * @remarks
 * A connector turns its service's answer into these at once; nothing of the service's own shape (its fields, statuses,
 * ids, paging) reaches the domain.
 */
import type { GanttItem } from '@vikha/domain';

/** A person the source names on a task: their id in the source and the name it shows. */
export interface TaskPerson {
  readonly id: string;
  readonly name: string;
}

/** Time logged on a task: by whom (an id), on which day, how long. */
export interface LoggedTime {
  readonly person: string | null;
  readonly date: string | null;
  readonly seconds: number;
}

/**
 * The project a task names, as its source knows it: an id that stays when the project is renamed there, unlike any of
 * another source, and the name the task was last read with.
 */
interface ProjectOrigin {
  readonly id: string;
  readonly readAs: string;
  /** What the source's own project starts the keys of its tasks with; absent where a project is no such one. */
  readonly key?: string;
}

/** A task: its item (project and epic not yet placed), the project it names, the people it names, its logged time. */
export interface SourcedTask {
  readonly item: GanttItem;
  /** The project named on the task itself, by its name now, or null. */
  readonly project: string | null;
  /** Absent when the source names no project, or gives it no id that stays. */
  readonly origin?: ProjectOrigin;
  /** The id of the project a task kept in Vikha is of; absent on a tracker's. */
  readonly keptIn?: string;
  /** The people the task names, as the source lists them: the authors of its changes, then its assignee. */
  readonly people: readonly TaskPerson[];
  readonly logged: readonly LoggedTime[];
}
