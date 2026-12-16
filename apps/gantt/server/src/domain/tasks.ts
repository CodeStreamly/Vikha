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

/** A task: its item (project and epic not yet placed), the project it names, the people it names, its logged time. */
export interface SourcedTask {
  readonly item: GanttItem;
  /** The project named on the task itself, or null. */
  readonly project: string | null;
  /** The people the task names, as the source lists them: the authors of its changes, then its assignee. */
  readonly people: readonly TaskPerson[];
  readonly logged: readonly LoggedTime[];
}
