// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Time off kept in Vikha: asked for by a person, decided on, changed or taken back, each step one more line of its
 * history.
 *
 * @remarks
 * A person asks for their own, and one who may enter somebody's asks for them; one who decides on somebody's time off
 * enters it for them, approved at once, and decides on what waits; on their own nobody but the owner does, whatever
 * their roles say, so what the owner asks for themselves is approved at once too. Only what an action is about is taken from what the page sends: who asks, the day, who decided and
 * where the time off stands are the server's to say.
 *
 * @security time off - only one whose role gives the right to that person's approves, declines, changes or enters it, the
 *   person who asks included in the refusal; one asks for another only by the right to enter theirs, and the history
 *   names who asked
 */
import {
  dayNumber,
  roundHalfEven,
  type KeptTimeOff,
  type RoleAct,
  type TimeOffAction,
  type TimeOffChange,
  type TimeOffKind,
  type TimeOffLine,
  type TimeOffState,
  type TimeOffTerms,
} from '@vikha/domain';
import { DecisionRefusedError } from './deciding.ts';
import { changeProblem, logged, RefusedError } from './recording.ts';
import type { Rights } from './rights.ts';

/** The longest time off taken, in days: about five years, so its days are never counted without end. */
const MAX_DAYS = 1830;

/** The most hours part of a day may take: all of it, since how long a day of theirs is differs by person. */
const MAX_HOURS = 24;

/** The longest note or reason. */
export const MAX_TEXT = 2000;

/** What a person enters of time off. */
export interface TimeOffSent extends TimeOffTerms {
  readonly kind: TimeOffKind;
  /** Why it is declined; asked of no other action. */
  readonly reason?: string;
}

/** What of time off a change may give new values: the days, the hours, the kind and the note. */
type TimeOffBefore = Pick<KeptTimeOff, 'from' | 'to' | 'hours' | 'kind' | 'note'>;

/** A line of a time off's history, with what it was before when the line changed that. */
export interface TimeOffStep extends TimeOffLine {
  readonly before?: TimeOffBefore;
}

/** Time off as a change leaves it, and the line of its history. */
export interface MovedTimeOff {
  readonly off: Omit<KeptTimeOff, 'id' | 'log'>;
  readonly step: TimeOffStep;
}

/** Who changes time off and why: their rights, the plan's people, and now to the minute. */
export interface TimeOffMaking {
  readonly change: TimeOffChange;
  readonly rights: Rights;
  readonly people: ReadonlySet<string>;
  readonly at: string;
}

/** Where time off stands before an action (null: not kept yet) and after it. */
interface Move {
  readonly from: readonly (TimeOffState | null)[];
  readonly to: TimeOffState;
}

/** What each action does to where time off stands. */
const MOVES: Readonly<Record<TimeOffAction, Move>> = {
  'timeOff.ask': { from: [null], to: 'asked' },
  'timeOff.add': { from: [null], to: 'approved' },
  'timeOff.approve': { from: ['asked'], to: 'approved' },
  'timeOff.decline': { from: ['asked'], to: 'declined' },
  'timeOff.edit': { from: ['approved'], to: 'approved' },
  'timeOff.withdraw': { from: ['asked', 'approved'], to: 'withdrawn' },
};

/** The day of a minute. */
function dayOf(at: string): string {
  return at.slice(0, 10);
}

/** What gives the right to each action on another's time off, by a role: either is enough. */
const BY: Readonly<Record<Exclude<TimeOffAction, 'timeOff.ask'>, readonly RoleAct[]>> = {
  'timeOff.add': ['decide'],
  'timeOff.approve': ['decide'],
  'timeOff.decline': ['decide'],
  'timeOff.edit': ['change', 'decide'],
  'timeOff.withdraw': ['delete', 'decide'],
};

/**
 * Whether a role gives somebody this action on this person's time off, not its being their own.
 *
 * @remarks
 * On one's own each is a decision: days changed stay approved, and days taken back once passed count as never taken.
 */
export function isArranging(rights: Rights, action: keyof typeof BY, person: string): boolean {
  const acts = person === rights.person ? (['decide'] as const) : BY[action];
  return acts.some((act) => rights.mayByRole('timeOff', act, person));
}

/** Why one who does not arrange this time off may not do this; null when they may: take their own back in time. */
function strangerProblem(off: Pick<KeptTimeOff, 'person' | 'to'>, { change, at }: TimeOffMaking): string | null {
  if (off.person !== change.by) return 'Only one who may edit time off does this';
  if (change.action !== 'timeOff.withdraw') {
    return 'Nobody but the owner decides on their own time off: ask one who may edit time off';
  }
  return off.to < dayOf(at) ? 'These days have passed: ask one who may edit time off to change them' : null;
}

/** Why this person may not do this to this time off; null when they may. */
function rightsProblem(off: Pick<KeptTimeOff, 'person' | 'to'>, making: TimeOffMaking): string | null {
  const { change, rights } = making;
  if (rights.isClient) return 'A client asks for no time off here';
  if (change.action === 'timeOff.ask') {
    const isTheirs = off.person === change.by || rights.mayByRole('timeOff', 'create', off.person);
    return isTheirs ? null : 'A person asks for their own time off only';
  }
  return isArranging(rights, change.action, off.person) ? null : strangerProblem(off, making);
}

/** Why the action does not fit where the time off stands; null when it does. */
function stateProblem(held: KeptTimeOff | null, { change }: TimeOffMaking): string | null {
  const isFitting = MOVES[change.action].from.includes(held === null ? null : held.state);
  if (held === null) return isFitting ? null : 'this time off is not kept yet';
  if (!isFitting) return `this time off is ${held.state}: that cannot be done to it now`;
  const isAsked = change.action === 'timeOff.withdraw' && held.state === 'asked';
  return isAsked && held.person !== change.by ? 'it waits for a decision: decline it, saying why' : null;
}

/** What is wrong with the hours of a part of a day; null when nothing is. */
function hoursProblem({ from, to, hours }: TimeOffTerms): string | null {
  if (hours === null) return null;
  if (from !== to) return 'hours are of one day only';
  return hours > 0 && hours <= MAX_HOURS ? null : `the hours of a day are above zero and at most ${String(MAX_HOURS)}`;
}

/** What is wrong with the days, the hours or the note; null when nothing is. */
export function termsProblem(terms: TimeOffTerms): string | null {
  const { from, to, note } = terms;
  if (to < from) return 'the last day cannot be before the first';
  if (dayNumber(to) - dayNumber(from) >= MAX_DAYS) return 'time off is five years long at most';
  if (note.length > MAX_TEXT) return `the note is up to ${String(MAX_TEXT)} characters`;
  return hoursProblem(terms);
}

/** The days, the hours, the kind and the note, as kept: the hours to a hundredth, the note with no space around it. */
export function termsOf({ from, to, hours, kind, note }: TimeOffBefore): TimeOffBefore {
  return { from, to, hours: hours === null ? null : roundHalfEven(hours, 2), kind, note: note.trim() };
}

/**
 * The reason of a decline, as kept.
 *
 * @throws RefusedError when it is missing or too long.
 */
function reasonOf({ reason }: TimeOffSent): string {
  const told = reason?.trim();
  if (told === undefined || told === '' || told.length > MAX_TEXT)
    throw new RefusedError(`a decline needs its reason (up to ${String(MAX_TEXT)} characters)`);
  return told;
}

/**
 * The days, the hours, the kind and the note sent, checked.
 *
 * @throws RefusedError saying what is wrong with them.
 */
function termsSent(sent: TimeOffSent): TimeOffBefore {
  const terms = termsOf(sent);
  const problem = termsProblem({ ...terms, person: sent.person });
  if (problem !== null) throw new RefusedError(problem);
  return terms;
}

/** Where time off that begins stands: what one who decides on their own asks for themselves waits for nobody. */
function startOf(person: string, { change, rights }: TimeOffMaking): TimeOffState {
  const isOwnWord = person === rights.person && isArranging(rights, 'timeOff.add', person);
  return isOwnWord ? 'approved' : MOVES[change.action].to;
}

/** Time off that begins: whose, the days sent, asked for today. */
function begun(sent: TimeOffSent, making: TimeOffMaking): MovedTimeOff['off'] {
  const { change, people, at } = making;
  if (!people.has(sent.person)) throw new RefusedError('who is away is not a person of the plan');
  const state = startOf(sent.person, making);
  const by = state === 'approved' ? change.by : null;
  return { person: sent.person, ...termsSent(sent), state, reason: '', asked: dayOf(at), by, source: null };
}

/** Kept time off as the action leaves it; one taken back still says who decided on it. */
function moved(held: KeptTimeOff, sent: TimeOffSent, { action, by }: TimeOffChange): MovedTimeOff['off'] {
  const { to: state } = MOVES[action];
  const terms = action === 'timeOff.edit' ? termsSent(sent) : termsOf(held);
  const reason = action === 'timeOff.decline' ? reasonOf(sent) : '';
  const decider = action === 'timeOff.withdraw' ? held.by : by;
  const { person, asked, source } = held;
  return { person, ...terms, state, reason, asked, by: decider, source };
}

/**
 * The time off as this change leaves it, with the line of its history; `held` is null for one that begins.
 *
 * @throws DecisionRefusedError when the person may not; RefusedError when it does not fit where the time off stands, or
 * when the days, the reason, who changes it or the summary is wrong.
 */
export function movedTimeOff(held: KeptTimeOff | null, sent: TimeOffSent, making: TimeOffMaking): MovedTimeOff {
  const { change, people, at } = making;
  const forbidden = rightsProblem(held ?? sent, making);
  if (forbidden !== null) throw new DecisionRefusedError(forbidden);
  const problem = changeProblem(change, people) ?? stateProblem(held, making);
  if (problem !== null) throw new RefusedError(problem);
  const step = logged(change, at);
  if (held === null) return { off: begun(sent, making), step };
  const off = moved(held, sent, change);
  return { off, step: change.action === 'timeOff.edit' ? { ...step, before: termsOf(held) } : step };
}
