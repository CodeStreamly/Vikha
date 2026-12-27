// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What no text of a request may hold: PostgreSQL keeps U+0000 in no text and no JSON, and in no JSON half of a sign that
 * takes two code units (an emoji cut in two).
 */

/**
 * Either as JSON writes it, after an odd number of backslashes, an even number being backslashes of the text: `u0000`, a
 * first half with no second after it, or a second with no first before it.
 */
const WRITTEN = /(?<!\\)(?:\\\\)*\\u(?:0000|d[89ab]..(?!\\ud[c-f])|(?<!\\ud[89ab]..\\u)d[c-f])/iu;

/** What whoever sent it is told. */
export const UNKEPT = 'The text holds a character that cannot be kept (U+0000 or half of an emoji): leave it out';

/** Whether this JSON holds it, in a value or in the name of a field. */
export function holdsUnkept(json: string): boolean {
  return WRITTEN.test(json);
}
