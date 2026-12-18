// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Where a follower of the plan stands: the day it last caught up and the events of the days before it already heard,
 * so each event is told once.
 *
 * @remarks
 * An event may come to light after the day it happened: a milestone moved in the tracker yesterday is in the plan only
 * once the tasks are pulled again. So the mark keeps the ids of the events of the last {@link LATE_DAYS} days it
 * heard, and an event of those days not among them is still new. An event that comes to light later than that is not
 * told.
 */
import { addDays } from './days.ts';
import type { PlanEvent } from './planEvents.ts';

/** How many days after it happened an event may still come to light and be told. */
export const LATE_DAYS = 7;

/** Where a follower stands: the day it last caught up, and the events it heard from {@link LATE_DAYS} before it. */
export interface EventsMark {
  readonly day: string;
  readonly heard: readonly string[];
}

/** What a follower is told: the events new to it, oldest first, where it stands after them, and whether more wait. */
export interface EventsPage {
  readonly events: readonly PlanEvent[];
  readonly mark: EventsMark;
  readonly hasMore: boolean;
}

/** The day a follower reads on, and the most events it takes at once (no limit when none is given). */
interface Reading {
  readonly today: string;
  readonly most: number | undefined;
}

/** The events of the days from `since` on: a day or a minute compares as text with the day it starts with. */
function inDays(events: readonly PlanEvent[], since: string): PlanEvent[] {
  return events.filter((event) => event.at >= since);
}

/** The mark of one who has heard every event up to today. */
export function caughtUp(events: readonly PlanEvent[], today: string): EventsMark {
  return { day: today, heard: inDays(events, addDays(today, -LATE_DAYS)).map((event) => event.id) };
}

/**
 * The events new to one at this mark, at most `most` of them, and where they stand after them.
 *
 * @remarks
 * With more waiting the mark keeps its day and adds what was told, so the next page goes on from there; once all are
 * told it moves to today.
 */
export function eventsAfter(events: readonly PlanEvent[], mark: EventsMark, reading: Reading): EventsPage {
  const heard = new Set(mark.heard);
  const fresh = inDays(events, addDays(mark.day, -LATE_DAYS)).filter((event) => !heard.has(event.id));
  const told = fresh.slice(0, reading.most);
  if (told.length === fresh.length) return { events: told, mark: caughtUp(events, reading.today), hasMore: false };
  return { events: told, mark: { day: mark.day, heard: [...mark.heard, ...told.map((e) => e.id)] }, hasMore: true };
}
