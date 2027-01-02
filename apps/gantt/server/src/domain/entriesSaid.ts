// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * An entry of the lists the workspace's tasks stand in as an agent names it: a status, a type or a priority, by its id
 * or by what it is called, one nobody renamed by the word the page shows in English.
 */
import { compared, type WorkEntry } from '@vikha/domain';
import { RefusedError } from './recording.ts';

/** What the page calls the starting entries in English, where it is not their id. */
const WORDS: ReadonlyMap<string, string> = new Map([
  ['todo', 'To Do'],
  ['progress', 'In Progress'],
  ['review', 'In Review'],
  ['epic', 'Milestone epic'],
  ['subtask', 'Sub-task'],
  ['high', 'High'],
  ['normal', 'Normal'],
  ['low', 'Low'],
]);

/** An entry of a list: a status, a type or a priority. */
export type Entry = Pick<WorkEntry['entry'], 'id' | 'name'>;

/** What an entry is called: its name, else the word the page shows in English. */
export function called({ id, name }: Entry): string {
  return name ?? WORDS.get(id) ?? id;
}

/** A word as it is compared, a letter with its mark one sign however it was typed. */
function spelled(word: string): string {
  return compared(word).normalize('NFC');
}

/** Whether this is the entry's id or what it is called. */
export function answersTo(entry: Entry, said: string): boolean {
  return [entry.id, called(entry)].some((word) => spelled(word) === spelled(said));
}

/** The entries as a refusal lists them. */
export function listed(entries: readonly Entry[]): string {
  return `There are: ${entries.map((entry) => `«${called(entry)}» (${entry.id})`).join(', ')}`;
}

/**
 * The one entry said.
 *
 * @throws RefusedError with what there is when none is meant, or more than one.
 */
export function meant<One extends Entry>(entries: readonly One[], said: string, noun: string): One {
  const [first, ...more] = entries.filter((entry) => answersTo(entry, said));
  if (first === undefined) throw new RefusedError(`No ${noun} is called «${said}». ${listed(entries)}`);
  if (more.length === 0) return first;
  throw new RefusedError(`More than one ${noun} is called «${said}»: use its other name or its id. ${listed(entries)}`);
}
