// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Whose time off a person sees, and how much of it.
 *
 * @remarks
 * A person has their own whole, whatever their rights are, and so does one who may edit time off with everybody's. A
 * colleague with a look at the time off area learns that somebody is away, on which days and for how many hours, once
 * that is approved: never why, never what waits, was declined or taken back.
 *
 * @security every plan and list of people sent - why somebody is away, and what they asked for, leaves only to them
 *   and to those who decide
 */
import { isTaken, type Access, type TimeOffEntry } from '@vikha/domain';

/** Who looks: their access, and who they are on the plan (null: nobody). */
interface Looking {
  readonly access: Access;
  readonly person: string | null;
}

/** Whether the one who looks has this person's time off whole: one who may edit time off, and the person themselves. */
export function isTimeOffWhole({ access, person }: Looking, away: string): boolean {
  return access.areas.timeOff === 'edit' || person === away;
}

/** The people the history of this person's own time off names: whoever entered it or decided on it. */
export function decidersOf(days: readonly TimeOffEntry[], person: string | null): string[] {
  return days.filter((away) => away.person === person).flatMap(({ log = [] }) => log.map((line) => line.by));
}

/** That somebody is away, and no more. */
function awayOnly({ id, person, from, to, hours }: TimeOffEntry): TimeOffEntry {
  return { ...(id === undefined ? {} : { id }), person, from, to, hours, note: '' };
}

/** The time off the one who looks may see, each as far as they may. */
export function timeOffSeen(days: readonly TimeOffEntry[], looking: Looking): TimeOffEntry[] {
  const isAwaySeen = looking.access.areas.timeOff !== 'none';
  return days.flatMap((away) => {
    if (isTimeOffWhole(looking, away.person)) return [away];
    return isAwaySeen && isTaken(away) ? [awayOnly(away)] : [];
  });
}
