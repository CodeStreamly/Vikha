// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Which tasks hold the words somebody looks for, and how close each is to them.
 *
 * @remarks
 * A task is found when every word is somewhere in it, in any case and as a part of a longer word too, its letters
 * compared after Unicode normalisation. Of each word its closest place counts: the key itself, then the title, the
 * labels, the criteria, the description and the comments, in one place a whole word before a part. Only the tasks given
 * are read, so the words of one the asker may not see are told as being in none.
 */
import type { GanttItem } from '@vikha/domain';

/** A text as it is compared, each way worked out once, the first time it is needed: many words are looked for in it. */
interface Compared {
  /** Its letters, in any case and however each was typed. */
  readonly letters: () => string;
  /** The same with one space on both sides of every word, whatever signs stood between them. */
  readonly apart: () => string;
}

/** A task as it is searched: its keys, and its texts by place, the closest place first. */
interface Searched {
  readonly keys: readonly Compared[];
  readonly places: readonly (readonly Compared[])[];
}

/** What a search by words comes to. */
interface WordsFound {
  /** How far each task found is from the words, by its key: the less, the closer. */
  readonly distances: ReadonlyMap<string, number>;
  /** The words no task holds, as they were said. */
  readonly missing: readonly string[];
}

/** What this works out, kept from the first time it is asked. */
function once(work: () => string): () => string {
  let worked: string | null = null;
  return () => (worked ??= work());
}

/** A text's letters as they are compared; a capital's small letter may come as two signs, put together once more. */
function lettersOf(text: string): string {
  return text.normalize('NFKC').toLowerCase().normalize('NFKC');
}

/** The text as it is compared. */
function comparedText(text: string): Compared {
  const letters = once(() => lettersOf(text));
  return {
    letters,
    apart: once(
      () =>
        ` ${letters()
          .replaceAll(/[^\p{L}\p{M}\p{N}]/gu, ' ')
          .trim()} `,
    ),
  };
}

/** The texts of one place as they are compared; none where the task has none there. */
function comparedAt(texts: Iterable<string | null | undefined> | null | undefined): Compared[] {
  return [...new Set(texts)].filter((text) => typeof text === 'string').map(comparedText);
}

/** The task as it is searched. */
function searched({ key, formerKeys, title, labels, criteria, description, comments }: GanttItem): Searched {
  const places = [[title], labels, criteria, [description], comments?.map(({ text }) => text)];
  return { keys: [key, ...new Set(formerKeys)].map(comparedText), places: places.map(comparedAt) };
}

/** The closest place of a word in a task, 0 for the key itself, and the texts there that hold it. */
interface Found {
  readonly word: Compared;
  readonly place: number;
  readonly texts: readonly Compared[];
}

/** Where this word is in the task; null when it is nowhere in it. */
function foundIn({ keys, places }: Searched, word: Compared): Found | null {
  if (keys.some((key) => key.letters() === word.letters())) return { word, place: 0, texts: [] };
  for (const [before, all] of places.entries()) {
    const texts = all.filter((text) => text.letters().includes(word.letters()));
    if (texts.length > 0) return { word, place: before + 1, texts };
  }
  return null;
}

/** How far the word is: by its place, a part of a longer word after a whole one there. */
function distanceOf({ word, place, texts }: Found): number {
  return place * 2 - (texts.some((text) => text.apart().includes(word.apart())) ? 1 : 0);
}

/** The words said, each once, in its first spelling. */
function wordsOf(said: string): string[] {
  const words = said.match(/\S+/gu) ?? [];
  const compared = words.map(lettersOf);
  return words.filter((word, at) => compared.indexOf(lettersOf(word)) === at);
}

/** The tasks that hold every one of these words, each with how far it is from them, and the words that are in none. */
export function wordsFound(items: readonly GanttItem[], said: string): WordsFound {
  const words = wordsOf(said);
  const compared = words.map(comparedText);
  const tasks = items.map((item) => {
    const task = searched(item);
    const places = compared.map((word) => foundIn(task, word));
    const found = places.filter((one) => one !== null);
    const isHeld = found.length === places.length;
    return {
      holds: places.map((one) => one !== null),
      distances: isHeld ? [[item.key, found.reduce((sum, one) => sum + distanceOf(one), 0)] as const] : [],
    };
  });
  return {
    distances: new Map(tasks.flatMap(({ distances }) => distances)),
    missing: words.filter((_, at) => tasks.every(({ holds }) => holds[at] === false)),
  };
}
