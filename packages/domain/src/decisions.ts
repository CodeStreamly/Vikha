// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What people decided about the problems (#444): a check switched off, a problem that is not one, and what they say of a
 * task so that a check leaves it alone.
 *
 * @remarks
 * The checks and the problems are two lists only ever added to, so each decision stays with who made it, when and why;
 * the last one about a check or a problem counts.
 */
import type { Change } from './history.ts';

/** What a person may say of a task: a milestone lives without a date, a task is the whole team's. */
export const ITEM_MARKS = ['noDate', 'shared'] as const;

/** One of {@link ITEM_MARKS}. */
export type ItemMark = (typeof ITEM_MARKS)[number];

/** What is said of each task, by its key. */
export type ItemMarks = Record<string, Partial<Record<ItemMark, boolean>>>;

/** Who decided, when (the team's time, to the minute) and why. */
interface Decided {
  by: string;
  at: string;
  comment: string;
}

/** A check switched off, or on again, for one project or (null) the whole workspace. */
export interface CheckDecision extends Decided {
  rule: string;
  project: string | null;
  on: boolean;
}

/** A problem said not to be one, with the facts it rested on, or (`returned`) taken back. */
export interface Dismissal extends Decided {
  id: string;
  rule: string;
  project: string | null;
  facts: string;
  returned: boolean;
}

/** What is done to a check: switched off, on again, or kept when Vikha proposed to switch it off. */
export type CheckAction = 'check.off' | 'check.on' | 'check.keep';

/** What the page sends with a decision about a check. */
export type CheckChange = Change<CheckAction>;

/** What is said of a problem: it is not one, or it is one after all. */
export type DismissalAction = 'problem.dismiss' | 'problem.return';

/** What the page sends with a decision about a problem; saying it is not one needs its reason. */
export type DismissalChange = Change<DismissalAction>;

/** What the page sends with a mark set on a task or taken off it. */
export type MarkChange = Change<'item.mark'>;
