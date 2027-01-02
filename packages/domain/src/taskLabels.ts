// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The labels of the tasks kept in Vikha: one set of words for the whole workspace, a word being the same label however
 * its capitals and its spaces are written.
 *
 * @remarks
 * The rules are the design system's `GanttLabels`. Of the spellings of one label the one in use wins, and a spelling
 * that stands on the very task being changed stays as it is there.
 */

/** The most characters of a label. */
const MAX_LABEL = 40;

/** What the labels of a task are settled by. */
interface LabelsKnown {
  /** The labels of the task as they stand; null for a task that has none. */
  readonly had: readonly string[] | null;
  /** The spelling in use of each label on the other tasks, by what its spellings share. */
  readonly inUse: ReadonlyMap<string, string>;
}

/** A sign with no look of its own (a zero-width space, a soft hyphen), but for the joiner of two pictures drawn as one. */
const UNSEEN = /(\p{Extended_Pictographic}[\uFE0F\p{Emoji_Modifier}]?\u200D(?=\p{Extended_Pictographic}))|\p{Cf}/gu;

/**
 * A label as it is kept: one space between its words, none around them, no sign nobody can see, and a letter with its
 * mark as one sign.
 */
function cleaned(word: string): string {
  return word.replaceAll(UNSEEN, '$1').normalize('NFC').trim().replaceAll(/\s+/gu, ' ');
}

/** What every spelling of one label shares; a capital's small letter may come as two signs, put together once more. */
export function commonSpelling(word: string): string {
  return cleaned(word).toLowerCase().normalize('NFC');
}

/** Whether the label is longer than one may be. */
export function isLabelLong(word: string): boolean {
  return Array.from(cleaned(word)).length > MAX_LABEL;
}

/**
 * The spelling in use of each label on tasks with these labels, by what its spellings share.
 *
 * @remarks
 * It is the one on the most tasks, of two on as many the first by the alphabet: the last one written into the map.
 */
export function labelsInUse(tasks: readonly (readonly string[] | null)[]): LabelsKnown['inUse'] {
  const times = new Map<string, number>();
  for (const word of tasks.flatMap((labels) => labels ?? [])) times.set(word, (times.get(word) ?? 0) + 1);
  const rising = [...times].sort(([one, less], [other, more]) => less - more || other.localeCompare(one));
  return new Map(rising.map(([word]) => [commonSpelling(word), word]));
}

/** Whether both lists hold the same words, whatever their order; neither says one twice. */
function isSameSet(one: readonly string[], other: readonly string[]): boolean {
  return one.length === other.length && one.every((word) => other.includes(word));
}

/**
 * The labels as a task keeps them: each once, in the spelling in use, in the order they were given; null for none.
 *
 * @remarks
 * The labels it had stay in their order when none came or went, so their order alone is no change.
 */
export function labelsKept(
  said: readonly string[] | null,
  { had, inUse }: LabelsKnown = { had: null, inUse: new Map() },
): string[] | null {
  const words = (said ?? []).map(cleaned).filter((word) => word !== '');
  const labels = words.map(commonSpelling);
  const now = words
    .filter((word, at) => labels.indexOf(commonSpelling(word)) === at)
    .map((word) => (had?.includes(word) === true ? word : (inUse.get(commonSpelling(word)) ?? word)));
  const kept = had !== null && isSameSet(had, now) ? [...had] : now;
  return kept.length === 0 ? null : kept;
}
