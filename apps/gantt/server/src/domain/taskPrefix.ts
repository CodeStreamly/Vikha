// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the keys of a workspace's own tasks start with: the key of their project, made of its name when none is chosen,
 * or, for a project with none, two to ten capital letters made of the workspace's address.
 *
 * @remarks
 * A name or an address of several words gives their first letters, one of a single word its first four. When that is
 * taken the start grows by its own letters, and at last by letters of the alphabet, so there is always one. A tracker
 * connected later may bring a project with the same start: its tasks are left out, since a key is of one task.
 */

import { keyFrom, latinIn, type TrackerProjects } from '@vikha/domain';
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

/** The starts taken already, asked of one at a time. */
type Taken = Pick<ReadonlySet<string>, 'has'>;

/** This start, then more and more of all the letters it was made of. */
function longer(start: string, all: string): string[] {
  const more = Array.from({ length: LONGEST - SHORT + 1 }, (_, length) => all.slice(0, SHORT + length));
  return [start.slice(0, LONGEST), ...more].filter(({ length }) => length >= SHORTEST);
}

/** Each of these a letter longer, by every letter in turn. */
function grown(some: readonly string[]): string[] {
  return some.flatMap((letters) => LETTERS.map((letter) => `${letters}${letter}`));
}

/** The first free of these starts; when none is, the letters they were made of with others after them. */
function firstFree(starts: readonly string[], all: string, taken: Taken): string {
  const own = starts.find((start) => !taken.has(start));
  if (own !== undefined) return own;
  const stem = all.slice(0, LONGEST - SHORTEST);
  let more = stem === '' ? grown(LETTERS) : LETTERS;
  let free: string | undefined;
  while (free === undefined) {
    free = more.map((letters) => `${stem}${letters}`).find((start) => !taken.has(start));
    more = grown(more);
  }
  return free;
}

/** The start of the workspace at this address that is not taken. */
export function prefixFor(address: string, taken: Taken): string {
  const words = address.split('-').map(lettersOf);
  const all = words.join('');
  return firstFree(longer(words.map((word) => word.slice(0, 1)).join(''), all), all, taken);
}

/** What a project's key is made of: its name and, where that has too few letters, the address of its workspace. */
interface KeyMadeOf {
  readonly name: string;
  readonly address: string;
}

/** The key of a project called so that is not taken. */
export function keyFor({ name, address }: KeyMadeOf, taken: Taken): string {
  const start = keyFrom(name);
  const all = latinIn(name);
  return start === '' ? prefixFor(address, taken) : firstFree(longer(start, all), all, taken);
}

/** What the key of a task starts with, before its number. */
export function prefixOf(key: string): string {
  return key.slice(0, Math.max(0, key.lastIndexOf('-')));
}

/** A task's key in the order of the plan: the number after the dash counts, so 9 comes before 10. */
export function keyOrder(key: string): readonly [string, number] {
  const dash = `${key}-`.indexOf('-');
  const number = key.slice(dash + 1);
  return [key.slice(0, dash), /^\d+$/u.test(number) ? Number(number) : 0];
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
 * its place would else be taken for those of the own one that has or had the same key, and so would one that another
 * task names.
 */
export function besideOwn(theirs: readonly SourcedTask[], own: readonly SourcedTask[]): Beside {
  const taken = prefixesTaken(own, own.flatMap(({ item }) => item.formerKeys ?? item.key).map(prefixOf));
  const isTaken = (key: string): boolean => taken.has(prefixOf(key));
  const isLeftOut = ({ item }: SourcedTask): boolean => isTaken(item.key);
  const why = 'since the keys of its tasks start as those of the tasks kept in Vikha do';
  return {
    tasks: theirs.filter((task) => !isLeftOut(task)).map((task) => without(isTaken, task)),
    notes: [...prefixesTaken(theirs.filter(isLeftOut))].map((prefix) => `${LEFT_OUT_NOTE}${prefix}, ${why}`),
  };
}
