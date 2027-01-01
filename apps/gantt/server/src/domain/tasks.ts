// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A task as a task source gives it, already in Vikha's words: the item the chart draws, and what the plan reads beside.
 *
 * @remarks
 * A connector turns its service's answer into these at once; nothing of the service's own shape (its fields, statuses,
 * ids, paging) reaches the domain.
 */
import { dayBegan, type GanttItem, type IsoDate, type WorkKnown } from '@vikha/domain';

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

/** What a source knows of when a task's work began, beside the hours logged on it. */
export interface Beginning extends Omit<WorkKnown, 'firstHours'> {
  /** The day a person said it began; null: it is counted. */
  readonly said: IsoDate | null;
}

/** The day the work began: the one a person said, else the one counted, these being its first hours. */
function beganOn({ said, ...known }: Beginning, firstHours: IsoDate | null): IsoDate | null {
  return said ?? dayBegan({ ...known, firstHours });
}

/**
 * The day the work began, of a task closed on this day: the one a person said as they said it, the one counted never
 * after the closing.
 *
 * @remarks
 * What a day is counted from may come after the end: hours written down once the work was over, a move made after the
 * task was resolved, or a closing said earlier. The work had begun by the day it closed, so that day is told.
 */
export function beganBy(beginning: Beginning, firstHours: IsoDate | null, closed: IsoDate | null): IsoDate | null {
  const began = beganOn(beginning, firstHours);
  const isAfterEnd = beginning.said === null && began !== null && closed !== null && began > closed;
  return isAfterEnd ? closed : began;
}

/** An item as its source gives it: its project and epic not yet placed, the day its work began not yet counted. */
export type SourcedItem = Omit<GanttItem, 'began'>;

/** A task: its item, the project it names, the people it names, its logged time and how its work began. */
export interface SourcedTask {
  readonly item: SourcedItem;
  /** The project named on the task itself, by its name now, or null. */
  readonly project: string | null;
  /** Absent when the source names no project, or gives it no id that stays. */
  readonly origin?: ProjectOrigin;
  /** The id of the project a task kept in Vikha is of; absent on a tracker's. */
  readonly keptIn?: string;
  /** The people the task names, as the source lists them: the authors of its changes, then its assignee. */
  readonly people: readonly TaskPerson[];
  readonly logged: readonly LoggedTime[];
  readonly beginning: Beginning;
}
