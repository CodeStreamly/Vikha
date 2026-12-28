// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A person's card and the notes on them as the page sends them (`POST /api/people/<id>/card`, `PUT /api/notes`),
 * validated strictly at the boundary.
 */
import { CONTRACT_KINDS, type CardChange } from '@vikha/domain';
import { z } from 'zod';
import type { CardAsked } from '../application/personCards.ts';
import { COUNTRIES } from '../common/workspaceSettings.ts';
import { changeBy, read, SEEN } from './bodies.ts';
import { ZONE } from './workspaceBodies.ts';

/** The longest role, e-mail or messenger. */
const MAX_FIELD = 320;

/** The longest text of an agreement's terms. */
const MAX_TERMS = 5000;

/** A field said in words; empty: not said. */
const FIELD = z.string().max(MAX_FIELD);

/** A day of the agreement, or none. */
const DAY = z.iso.date().nullable();

/** A working week: from which day it counts, and the hours of its seven days from Monday. */
const WEEK = z.strictObject({ from: z.iso.date(), hours: z.array(z.number()).length(7) });

/** Whose public holidays count from this day: a country's, none, or the workspace's (null). */
const LAND = z.strictObject({ from: z.iso.date(), country: z.enum(COUNTRIES).nullable() });

/** The most working weeks, and the most countries, a card holds. */
const MAX_SET = 200;

/** The days of leave a year, or null when they are not counted. */
const LEAVE = z.strictObject({ days: z.number() }).nullable();

/** What the card says: the agreement only from one it was sent to. */
export const CARD = z.strictObject({
  role: FIELD,
  email: FIELD,
  chat: FIELD,
  tz: z.union([z.literal(''), ZONE]),
  contract: z.enum(CONTRACT_KINDS).exactOptional(),
  contractFrom: DAY.exactOptional(),
  contractTo: DAY.exactOptional(),
  terms: z.string().max(MAX_TERMS).exactOptional(),
  leave: LEAVE.exactOptional(),
  weeks: z.array(WEEK).max(MAX_SET).exactOptional(),
  countries: z.array(LAND).max(MAX_SET).exactOptional(),
});

/** A card's save, on the version it was opened at. */
const CARD_SAVE = z.strictObject({ card: CARD, seen: SEEN, change: changeBy(['person.edit']) });

/** A note's save: whom it is on, and its text. */
const NOTE_SAVE = z.strictObject({ person: z.string().min(1).max(300), text: z.string() });

/** The card and the change of a card's save. */
export function cardSave(text: string): Omit<CardAsked, 'person'> & { readonly change: CardChange } {
  return read(CARD_SAVE, text);
}

/** Whom the note is on, and its text. */
export function noteSave(text: string): z.infer<typeof NOTE_SAVE> {
  return read(NOTE_SAVE, text);
}
