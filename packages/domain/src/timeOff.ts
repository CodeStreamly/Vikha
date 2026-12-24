// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A person's time off: kept in Vikha, where it is asked for and decided on, or a day the team's own list marks away.
 *
 * @remarks
 * Only approved time off takes hours from its person; the rest is shown and counts for nothing. Days of the team's own
 * list carry no state and count as approved.
 */
import type { Change, LogEntry } from './history.ts';

/** The kinds of time off. */
export const TIME_OFF_KINDS = ['leave', 'sick', 'unpaid', 'other'] as const;

/** Why somebody is away. */
export type TimeOffKind = (typeof TIME_OFF_KINDS)[number];

/** Where time off stands: it waits for a decision, or was decided on, or taken back. */
export const TIME_OFF_STATES = ['asked', 'approved', 'declined', 'withdrawn'] as const;

/** One of {@link TIME_OFF_STATES}. */
export type TimeOffState = (typeof TIME_OFF_STATES)[number];

/** What is done with time off; `timeOff.add` enters it for anyone, approved at once. */
export const TIME_OFF_ACTIONS = [
  'timeOff.ask',
  'timeOff.add',
  'timeOff.approve',
  'timeOff.decline',
  'timeOff.edit',
  'timeOff.withdraw',
] as const;

/** One of {@link TIME_OFF_ACTIONS}. */
export type TimeOffAction = (typeof TIME_OFF_ACTIONS)[number];

/** What the team's calendar did in a step nobody made: it held the event first, got it later, moved it or lost it. */
export const TIME_OFF_LINE_KINDS = [
  'wasInCalendar',
  'cameFromCalendar',
  'movedInCalendar',
  'deletedInCalendar',
] as const;

/** One of {@link TIME_OFF_LINE_KINDS}. */
export type TimeOffLineKind = (typeof TIME_OFF_LINE_KINDS)[number];

/** One line of a time off's history. */
export interface TimeOffLine extends LogEntry<TimeOffAction> {
  /** What the team's calendar did; absent on a step a person made and on a line kept before the kinds were. */
  kind?: TimeOffLineKind;
}

/** What the page sends with a change of time off. */
export type TimeOffChange = Change<TimeOffAction>;

/** What time off is of: whose, the first and the last day, the hours when it is part of one day, and why. */
export interface TimeOffTerms {
  person: string;
  from: string;
  to: string;
  note: string;
  hours: number | null;
}

/** Time off as Vikha keeps it, with every change of it. */
export interface KeptTimeOff extends TimeOffTerms {
  id: string;
  kind: TimeOffKind;
  state: TimeOffState;
  /** Why it was declined; empty for any other. */
  reason: string;
  /** The day it was asked for or entered. */
  asked: string;
  /** Who decided last; null while nobody did. */
  by: string | null;
  /** Where it came from when nobody entered it in Vikha: the team's calendar; null for any other. */
  source: 'calendar' | null;
  log: TimeOffLine[];
}

/** A day or days away on the plan: what is not kept in Vikha, or not for this reader to know, is left out. */
export interface TimeOffEntry extends TimeOffTerms, Partial<Omit<KeptTimeOff, keyof TimeOffTerms>> {}

/** Whether the time off takes its hours from its person. */
export function isTaken({ state }: Pick<TimeOffEntry, 'state'>): boolean {
  return state === undefined || state === 'approved';
}
