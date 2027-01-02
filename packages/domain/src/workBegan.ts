// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Whether work on a task has begun, asked of the task as the chart draws it.
 *
 * @remarks
 * The rule is `taskDays.ts`'s: a task put into a blocked status before anybody took it has not begun, and one begun and
 * then blocked or moved back has.
 */
import type { IsoDate } from './days.ts';
import { isUnbegun } from './taskDays.ts';
import { drawnMeaning } from './taskRules.ts';
import { WORK_MEANINGS } from './work.ts';

/** What of a task tells whether work on it has begun. */
export interface WorkStanding {
  readonly status: string;
  /** The day it began; absent or null while none is known. */
  readonly began?: IsoDate | null;
}

/** The statuses, as the chart draws them, work has not begun in. */
const UNBEGUN_IN: ReadonlySet<string> = new Set(
  WORK_MEANINGS.filter(isUnbegun).map((means) => drawnMeaning(means).status),
);

/** Whether the task stands where work has not begun, whatever was done of it before. */
export function isUnbegunNow({ status }: Pick<WorkStanding, 'status'>): boolean {
  return UNBEGUN_IN.has(status);
}

/** Whether work on the task has begun: by where it stands, else by the day it is known to have begun before. */
export function workBegan(task: WorkStanding): boolean {
  return !isUnbegunNow(task) || Boolean(task.began);
}
