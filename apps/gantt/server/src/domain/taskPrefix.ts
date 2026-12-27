// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the keys of a workspace's own tasks start with: two to ten capital letters made of its address, that no project
 * of a connected tracker has.
 *
 * @remarks
 * An address of several words gives their first letters, one of a single word its first four. When that is taken the
 * start grows by the address's own letters, and at last by letters of the alphabet, so there is always one. A tracker
 * connected later may bring a project with the same start: its tasks are left out, since a key is of one task.
 */

import type { TrackerProjects } from '@vikha/domain';
import type { SourcedTask } from './tasks.ts';

/** How many letters a prefix may have. */
const [SHORTEST, LONGEST] = [2, 10];

/** How many letters of a single word are taken first. */
const SHORT = 4;

/** The letters of the alphabet, as a prefix writes them. */
const LETTERS = Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ');

/** The Latin letters of the text, as capitals. */
function lettersOf(text: string): string {
  return text.toUpperCase().replace(/[^A-Z]/gu, '');
}

/** What the address itself gives, the first the best: its words' first letters, then more and more of its letters. */
function ofAddress(address: string): string[] {
  const words = address.split('-').map(lettersOf);
  const [first, all] = [words.map((word) => word.slice(0, 1)).join(''), words.join('')];
  const longer = Array.from({ length: LONGEST - SHORT + 1 }, (_, more) => all.slice(0, SHORT + more));
  return [first.slice(0, LONGEST), ...longer].filter(({ length }) => length >= SHORTEST);
}

/** Each of these a letter longer, by every letter in turn. */
function grown(some: readonly string[]): string[] {
  return some.flatMap((letters) => LETTERS.map((letter) => `${letters}${letter}`));
}

/** The prefix of the workspace at this address that none of these projects has. */
export function prefixFor(address: string, taken: ReadonlySet<string>): string {
  const own = ofAddress(address).find((prefix) => !taken.has(prefix));
  if (own !== undefined) return own;
  const stem = lettersOf(address).slice(0, LONGEST - SHORTEST);
  let more = stem === '' ? grown(LETTERS) : LETTERS;
  let free: string | undefined;
  while (free === undefined) {
    free = more.map((letters) => `${stem}${letters}`).find((prefix) => !taken.has(prefix));
    more = grown(more);
  }
  return free;
}

/** What the key of a task starts with, before its number. */
export function prefixOf(key: string): string {
  return key.slice(0, Math.max(0, key.lastIndexOf('-')));
}

/** What the keys of these tasks start with and, of a connected tracker, of its projects chosen: none of it is free. */
export function prefixesTaken(tasks: readonly SourcedTask[], chosen: TrackerProjects = []): Set<string> {
  return new Set([...tasks.map(({ item }) => prefixOf(item.key)), ...(chosen === 'all' ? [] : chosen)]);
}

/** How the note of a tracker's project left out starts. */
export const LEFT_OUT_NOTE = 'Tracker project not shown: ';

/** The tracker's tasks shown beside Vikha's own, and a note of each of its projects that is not. */
interface Beside {
  readonly tasks: readonly SourcedTask[];
  readonly notes: readonly string[];
}

/** The tracker's task naming none of those left out: under it, before it or after it. */
function without(isLeftOut: (key: string) => boolean, { item, ...rest }: SourcedTask): SourcedTask {
  const { parent, blocks, blockedBy } = item;
  const isNamed = (key: string): boolean => !isLeftOut(key);
  return {
    ...rest,
    item: {
      ...item,
      ...{ parent: parent !== null && isNamed(parent) ? parent : null, blocks: blocks.filter(isNamed) },
      ...(blockedBy === undefined ? {} : { blockedBy: blockedBy.filter(isNamed) }),
    },
  };
}

/**
 * The tracker's tasks without those of a project whose keys start as the own tasks' do: a task of theirs, its hours and
 * its place would else be taken for those of the own one of the same key, and so would one that another task names.
 */
export function besideOwn(theirs: readonly SourcedTask[], own: readonly SourcedTask[]): Beside {
  const taken = prefixesTaken(own);
  const isTaken = (key: string): boolean => taken.has(prefixOf(key));
  const isLeftOut = ({ item }: SourcedTask): boolean => isTaken(item.key);
  const why = 'since the keys of its tasks start as those of the tasks kept in Vikha do';
  return {
    tasks: theirs.filter((task) => !isLeftOut(task)).map((task) => without(isTaken, task)),
    notes: [...prefixesTaken(theirs.filter(isLeftOut))].map((prefix) => `${LEFT_OUT_NOTE}${prefix}, ${why}`),
  };
}
