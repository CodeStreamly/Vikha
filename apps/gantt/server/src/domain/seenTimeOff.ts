// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Whose time off a person sees, and how much of it.
 *
 * @remarks
 * A person has their own whole, whatever their rights are, and so does one who decides on it or changes it for them.
 * Whoever sees somebody's time off, or their load, which is counted without it, learns that they are away, on which days
 * and for how many hours, once that is approved: never why, never what waits, was declined or taken back.
 *
 * @security every plan and list of people sent - why somebody is away, and what they asked for, leaves only to them
 *   and to those who arrange their time off
 */
import { isTaken, type KeptTimeOff, type TimeOffEntry } from '@vikha/domain';
import type { Rights } from './rights.ts';

/** Whether somebody has this person's time off whole: one who decides on it or changes it, and the person themselves. */
export function isTimeOffWhole(rights: Rights, away: string): boolean {
  return rights.person === away || rights.mayFor('timeOff', 'decide', away) || rights.mayFor('timeOff', 'change', away);
}

/** Whether somebody is told on which days this person is away. */
export function isAwaySeen(rights: Rights, away: string): boolean {
  return rights.mayFor('timeOff', 'see', away) || rights.mayFor('load', 'see', away) || isTimeOffWhole(rights, away);
}

/** That somebody is away, and no more. */
function awayOnly({ id, person, from, to, hours }: TimeOffEntry): TimeOffEntry {
  return { ...(id === undefined ? {} : { id }), person, from, to, hours, note: '' };
}

/** The time off as somebody who moved it is answered: whole, or where it stands now and no more. */
export function timeOffAnswered(kept: KeptTimeOff, rights: Rights): TimeOffEntry {
  return isTimeOffWhole(rights, kept.person) ? kept : { ...awayOnly(kept), state: kept.state };
}

/** The time off somebody may see, each as far as they may. */
export function timeOffSeen(days: readonly TimeOffEntry[], rights: Rights): TimeOffEntry[] {
  return days.flatMap((away) => {
    if (isTimeOffWhole(rights, away.person)) return [away];
    return isAwaySeen(rights, away.person) && isTaken(away) ? [awayOnly(away)] : [];
  });
}
