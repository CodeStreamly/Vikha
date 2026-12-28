// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The key a project's name suggests: the short start its tasks are numbered by, `HS` for «Harbor site». */

/** The Latin letters of the 32 Cyrillic letters from U+0430 on, in their order; empty for a sign that is not said. */
const FROM_A = 'a b v g d e zh z i i k l m n o p r s t u f kh ts ch sh shch  y  e iu ia'.split(' ');

/** The Latin letters of every Cyrillic letter a name may hold, by its code point. */
const LATIN: ReadonlyMap<number, string> = new Map([
  ...FROM_A.map((latin, place) => [0x430 + place, latin] as const),
  ...([
    [0x451, 'e'],
    [0x454, 'ie'],
    [0x456, 'i'],
    [0x457, 'i'],
    [0x491, 'g'],
  ] as const),
]);

/** The most first characters a key takes from a name's words, and the most of its only word. */
const MOST = 4;

/** The fewest characters a key has. */
const FEWEST = 2;

/** The Latin letters of this Cyrillic one; the letter itself when the table has none, so it parts the words. */
function latinOf(letter: string): string {
  return LATIN.get(letter.charCodeAt(0)) ?? letter;
}

/** The name's words in Latin capitals and digits, from its first letter on; put in capitals last, as one letter may be two there. */
function wordsOf(name: string): string[] {
  const latin = name.toLowerCase().replaceAll(/\p{Script=Cyrillic}/gu, latinOf);
  const plain = latin.normalize('NFD').replaceAll(/\p{M}/gu, '');
  return plain
    .replace(/^[^a-z]+/u, '')
    .split(/[^a-z0-9]/u)
    .map((word) => word.toUpperCase());
}

/** Every letter and digit of this name a key may take, in Latin capitals, from its first letter on. */
export function latinIn(name: string): string {
  return wordsOf(name).join('');
}

/**
 * The key this name suggests: the first character of each of its words, four of them at most, or the first four of its
 * only word, in capitals; empty when the name has too few Latin letters and digits to make one.
 *
 * @remarks
 * A Cyrillic name is read in Latin letters, any other mark on a letter is dropped, and whatever else is no letter or
 * digit parts the words. Whether the key is free is for whoever keeps the projects to say.
 */
export function keyFrom(name: string): string {
  const initials = wordsOf(name)
    .map((word) => word.charAt(0))
    .join('');
  const taken = initials.length < FEWEST ? latinIn(name) : initials;
  return taken.length < FEWEST ? '' : taken.slice(0, MOST);
}
