// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the team's calendar is to show of the time off kept in Vikha, and what to change in it so that it does (#427).
 *
 * @remarks
 * Approved time off is shown by one event: the one somebody else put there and it was taken in from, for as long as
 * that says the truth of everyone it was taken in for; else one Vikha writes, which says who is away and never why. An
 * event of Vikha's that was moved, renamed or deleted is written again, and it goes with its time off. An event of
 * somebody else's that is no longer true goes too, unless somebody in it still waits for a decision or was declined; a
 * request the calendar itself took back says nothing of its event, which is of others by then.
 *
 * What ended longer ago than `PAST_DAYS` is left as the calendar has it, and so is the time off of a person no
 * longer on the chart and what another workspace's Vikha wrote.
 */
import { addDays, type GanttPerson, type KeptTimeOff } from '@vikha/domain';
import { hoursOf, type LinkedEvent } from './takingIn.ts';
import type { TimeOff } from './timeOff.ts';

/** How many days after its last day time off is still written into the calendar: a sick day is entered after it. */
const PAST_DAYS = 31;

/** An event as Vikha writes it: whose days away, and the time off it is for. */
export interface AwayEvent {
  readonly off: string;
  readonly title: string;
  readonly first: string;
  readonly last: string;
}

/** One change of the calendar: an event of Vikha's written as it is to be, or an event of these time offs removed. */
export type EventChange =
  | { readonly kind: 'write'; readonly away: AwayEvent }
  | { readonly kind: 'remove'; readonly event: string; readonly offs: readonly string[] };

/** What a calendar is made to follow: its events, what was taken in from it, the time off kept, the people, today. */
export interface Following {
  readonly events: readonly TimeOff[];
  readonly links: readonly LinkedEvent[];
  readonly kept: readonly KeptTimeOff[];
  readonly people: readonly GanttPerson[];
  readonly today: string;
}

/** Whether the time off ended too long ago to be written. */
function isPast({ to }: KeptTimeOff, today: string): boolean {
  return to < addDays(today, -PAST_DAYS);
}

/** The person of approved time off the calendar is to show; undefined when it is left as it is. */
function shownPerson(off: KeptTimeOff, { people, today }: Following): GanttPerson | undefined {
  return isPast(off, today) ? undefined : people.find(({ id }) => id === off.person);
}

/** Whether somebody else's event says the truth of this time off; one not decided on well is not Vikha's to correct. */
function isTrueOf(event: TimeOff, off: KeptTimeOff, following: Following): boolean {
  if (off.state !== 'approved') return off.state !== 'withdrawn';
  const person = shownPerson(off, following);
  if (person === undefined) return true;
  return event.first === off.from && event.last === off.to && hoursOf(event, person) === off.hours;
}

/** Whether the calendar itself took the request back: its event was deleted in it, or is somebody else's since. */
function isLostThere({ log }: KeptTimeOff): boolean {
  return log.at(-1)?.kind === 'deletedInCalendar';
}

/** What somebody else's events do for the time off: which approved ones they show, and which events are to go. */
interface Others {
  readonly shown: ReadonlySet<string>;
  readonly gone: readonly EventChange[];
}

/** What the events somebody else put there do for the time off taken in from them. */
function othersOf(following: Following): Others {
  const kept = new Map(following.kept.map((off) => [off.id, off]));
  const linked = Map.groupBy(following.links, ({ event }) => event);
  const [shown, gone]: [Set<string>, EventChange[]] = [new Set(), []];
  for (const event of following.events) {
    const offs = (linked.get(event.id) ?? [])
      .flatMap(({ off }) => kept.get(off) ?? [])
      .filter((off) => !isLostThere(off));
    const rightly = offs.filter((off) => isTrueOf(event, off, following)).map(({ id }) => id);
    const isLeft =
      rightly.length === offs.length || offs.some(({ state }) => state === 'asked' || state === 'declined');
    if (isLeft) for (const id of rightly) shown.add(id);
    else gone.push({ kind: 'remove', event: event.id, offs: offs.map(({ id }) => id) });
  }
  return { shown, gone };
}

/** The event Vikha writes for this person's time off. */
function awayOf({ id, from, to, hours }: KeptTimeOff, { name }: GanttPerson): AwayEvent {
  const part = hours === null ? '' : `, ${String(hours)} h`;
  return { off: id, title: `${name} — away${part}`, first: from, last: to };
}

/** Whether these events of Vikha's are the one to be, as it is to be. */
function isWritten([only, ...more]: readonly TimeOff[], { title, first, last }: AwayEvent): boolean {
  if (only === undefined || more.length > 0 || only.hours !== null) return false;
  return only.summary === title && only.first === first && only.last === last;
}

/** What the calendar holds of a time off now: Vikha's own events of it, and whether somebody else's shows it. */
interface Held {
  readonly own: readonly TimeOff[];
  readonly isShown: boolean;
}

/** What to change in Vikha's own events of this time off. */
function ownChanges(off: KeptTimeOff, { own, isShown }: Held, following: Following): EventChange[] {
  if (off.state !== 'approved' || isShown) {
    return own.map(({ id }) => ({ kind: 'remove', event: id, offs: [off.id] }));
  }
  const person = shownPerson(off, following);
  if (person === undefined) return [];
  const away = awayOf(off, person);
  return isWritten(own, away) ? [] : [{ kind: 'write', away }];
}

/** What to change in the calendar so that it shows the time off kept, what is written before what is removed. */
export function changesFor(following: Following): EventChange[] {
  const { shown, gone } = othersOf(following);
  const own = Map.groupBy(following.events, ({ wrote }) => wrote);
  const changes = following.kept.flatMap((off) =>
    ownChanges(off, { own: own.get(off.id) ?? [], isShown: shown.has(off.id) }, following),
  );
  const [written, removed] = [
    changes.filter(({ kind }) => kind === 'write'),
    changes.filter(({ kind }) => kind === 'remove'),
  ];
  return [...written, ...removed, ...gone];
}

/** How much time off these changes are of. */
export function countOf(changes: readonly EventChange[]): number {
  return new Set(changes.flatMap((change) => (change.kind === 'write' ? [change.away.off] : change.offs))).size;
}

/** Whether the time off was ever approved, so the calendar was made to show it. */
function wasApproved({ state, log }: KeptTimeOff): boolean {
  return (
    state === 'approved' ||
    (state === 'withdrawn' && log.some(({ action }) => action === 'timeOff.approve' || action === 'timeOff.add'))
  );
}

/**
 * How much time off changed since the calendar last answered at this minute; all that it is to show when it never did.
 *
 * @remarks
 * It stands in for {@link changesFor} while the calendar's events cannot be read.
 */
export function changedSince(kept: readonly KeptTimeOff[], answered: string | null, today: string): number {
  if (answered === null) return kept.filter((off) => off.state === 'approved' && !isPast(off, today)).length;
  return kept.filter((off) => wasApproved(off) && (off.log.at(-1)?.at ?? '') > answered).length;
}
