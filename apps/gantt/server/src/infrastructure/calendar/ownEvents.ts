// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The ids of the events Vikha writes into a Google calendar: `vikha` and the time off's own id, so an event says what
 * it is of and writing it twice makes one event.
 *
 * @remarks
 * Google takes an id of 5 to 1024 of the letters `a` to `v` and digits. One day of an event somebody made repeat has
 * the event's id with the day after it.
 */

/** What an id of Vikha's is made of: the 32 digits of a uuid, in the groups it is written in. */
const OWN = /^vikha([0-9a-f]{8})([0-9a-f]{4})([0-9a-f]{4})([0-9a-f]{4})([0-9a-f]{12})(?:_.*)?$/u;

/** The id of the event Vikha writes for the time off with this id. */
export function ownEventId(off: string): string {
  return `vikha${off.replaceAll('-', '')}`;
}

/** The id of the time off Vikha wrote the event with this id for; null for an event Vikha did not write. */
export function writtenFor(event: string): string | null {
  const groups = OWN.exec(event);
  return groups === null ? null : groups.slice(1).join('-');
}
