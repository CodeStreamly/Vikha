// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A change to a workspace's statuses or types said in words, as an agent says it: each entry by its id or its name, and
 * what an edit leaves out staying as it is.
 *
 * @remarks
 * The words are looked up in the lists held as the change is made, never in those read before, so nothing somebody
 * saved in between is lost. The rules of what may be done are `changingWork.ts`'s.
 */
import {
  compared,
  removalTargets,
  type GanttItem,
  type WorkAsked,
  type WorkEntry,
  type WorkLevel,
  type WorkLists,
  type WorkMeaning,
  type WorkRemoving,
} from '@vikha/domain';
import { workChanged, WorkRefusedError, type WorkChanged } from './changingWork.ts';
import { RefusedError } from './recording.ts';
import { tasksWith } from './workCounts.ts';

/** A status or a type added. */
type Adding =
  | { readonly action: 'work.add'; readonly list: 'statuses'; readonly name: string; readonly means: WorkMeaning }
  | {
      readonly action: 'work.add';
      readonly list: 'types';
      readonly name: string;
      readonly level: WorkLevel;
      /** The statuses it goes through; null for every one. */
      readonly statuses: readonly string[] | null;
    };

/** A status or a type changed. */
type Editing = { readonly action: 'work.edit'; readonly entry: string; readonly name?: string | undefined } & (
  | { readonly list: 'statuses'; readonly means?: WorkMeaning | undefined }
  | { readonly list: 'types'; readonly statuses?: readonly string[] | null | undefined }
);

/** A status or a type removed, and where its tasks go. */
interface Removing {
  readonly action: 'work.remove';
  readonly list: WorkEntry['list'];
  readonly entry: string;
  readonly to?: string | undefined;
}

/** One change in words; every entry in it is named by its id or its name. */
export type WorkSaid = Adding | Editing | Removing;

/** What a refusal calls an entry of each list. */
const NOUNS = { statuses: 'status', types: 'type' } as const;

/** What the page calls the starting entries in English, where it is not their id. */
const WORDS: ReadonlyMap<string, string> = new Map([
  ['todo', 'To Do'],
  ['progress', 'In Progress'],
  ['review', 'In Review'],
  ['epic', 'Milestone epic'],
  ['subtask', 'Sub-task'],
]);

/** An entry of either list. */
type Entry = WorkEntry['entry'];

/** What an entry is called: its name, else the word the page shows in English. */
function called({ id, name }: Entry): string {
  return name ?? WORDS.get(id) ?? id;
}

/** Whether this is the entry's id or what it is called. */
function answersTo(entry: Entry, said: string): boolean {
  return [entry.id, called(entry)].some((word) => compared(word) === compared(said));
}

/** The entries as a refusal lists them. */
function listed(entries: readonly Entry[]): string {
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

/** The ids of the statuses said, each once; null for every one. */
function idsOf({ statuses }: WorkLists, said: readonly string[] | null): string[] | null {
  return said === null ? null : [...new Set(said.map((one) => meant(statuses, one, NOUNS.statuses).id))];
}

/**
 * The name to keep for the entry (null: a new one), a starting one called what it is called already staying unnamed.
 *
 * @throws WorkRefusedError when a starting entry nobody renamed is shown by this name.
 */
function nameFor(entries: readonly Entry[], was: Entry | null, name: string): string | null {
  if (was?.name === null && answersTo(was, name)) return null;
  const isShown = entries.some((entry) => entry.name === null && answersTo(entry, name));
  if (isShown) throw new WorkRefusedError('name', 'taken');
  return name;
}

/** The addition with the ids of what it names. */
function added(held: WorkLists, said: Adding): WorkAsked {
  const name = nameFor(held[said.list], null, said.name);
  if (said.list === 'statuses') return { action: said.action, list: said.list, entry: { name, means: said.means } };
  const { action, list, level } = said;
  return { action, list, entry: { name, level, statuses: idsOf(held, said.statuses) } };
}

/** The edit over the entry as it is held, with the ids of what it names. */
function edited(held: WorkLists, said: Editing): WorkAsked {
  const { action } = said;
  if (said.list === 'statuses') {
    const was = meant(held.statuses, said.entry, NOUNS.statuses);
    const name = said.name === undefined ? was.name : nameFor(held.statuses, was, said.name);
    return { action, list: said.list, was, entry: { name, means: said.means ?? was.means } };
  }
  const was = meant(held.types, said.entry, NOUNS.types);
  const name = said.name === undefined ? was.name : nameFor(held.types, was, said.name);
  const statuses = said.statuses === undefined ? was.statuses : idsOf(held, said.statuses);
  return { action, list: said.list, was, entry: { name, statuses } };
}

/** The entry that is said, and its removal with its tasks going nowhere yet. */
function leaving(
  held: WorkLists,
  { action, list, entry }: Removing,
): { readonly was: WorkEntry; readonly asked: WorkRemoving } {
  if (list === 'types') {
    const type = meant(held.types, entry, NOUNS.types);
    return { was: { list, entry: type }, asked: { action, list, was: type, to: null } };
  }
  const status = meant(held.statuses, entry, NOUNS.statuses);
  return { was: { list, entry: status }, asked: { action, list, was: status, to: null } };
}

/** The workspace's tasks, and those of them the one asking sees. */
interface Tasks {
  readonly items: readonly GanttItem[];
  readonly seen: readonly GanttItem[];
}

/** How many tasks an entry has, as one who sees this many is told: that there are others, never how many. */
function countSaid(known: number, isMore: boolean): string {
  if (!isMore) return String(known);
  return known === 0 ? 'none you see' : `${String(known)} you see, and more`;
}

/**
 * The entry removed.
 *
 * @throws WorkRefusedError when it cannot go; RefusedError when it has tasks and nothing says where they go, or nothing
 * they could go to is called so.
 */
function removed(held: WorkLists, said: Removing, { items, seen }: Tasks): WorkChanged {
  const { was, asked } = leaving(held, said);
  const alone = workChanged(held, asked, was.entry.id);
  const [noun, targets] = [NOUNS[said.list], removalTargets(held, was)];
  const places = [...held[said.list]].filter(({ id }) => targets.includes(id));
  if (said.to !== undefined) {
    const to = meant(places, said.to, `${noun} its tasks may go to`).id;
    return workChanged(held, { ...asked, to }, was.entry.id);
  }
  const [tasks, known] = [tasksWith(held, items, was), tasksWith(held, seen, was)];
  if (tasks === 0) return alone;
  const has = `The ${noun} «${called(was.entry)}» has tasks (${countSaid(known, tasks > known)})`;
  throw new RefusedError(`${has}: ask the person where they go and say it in "to". ${listed(places)}`);
}

/**
 * The lists held with the change said made, and its line in the history; `id` the id of an entry it
 * adds.
 *
 * @throws RefusedError when what it names is not there, or a removal leaves tasks with nowhere to go; WorkRefusedError
 * when the lists could not be worked by after it.
 */
export function workSaid(
  held: WorkLists,
  said: WorkSaid,
  { id, ...tasks }: Tasks & { readonly id: string },
): WorkChanged {
  if (said.action === 'work.remove') return removed(held, said, tasks);
  return workChanged(held, said.action === 'work.add' ? added(held, said) : edited(held, said), id);
}
