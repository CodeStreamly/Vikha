// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * One change to the statuses or types of a workspace's tasks, made to what is held at that moment, and its line in the
 * workspace's history.
 *
 * @remarks
 * The change carries the entry as the page read it. One changed since by somebody else is not changed over: the change
 * is refused as sent on what is no more. A change of any other entry goes through, so of two people changing two
 * entries both keep theirs. The line names the entry as it was called before, since after a rename or a removal nothing
 * else does. A save of an entry as it is held changes nothing and leaves no line.
 */
import {
  canonical,
  meaningStuck,
  removalStuck,
  removalTargets,
  trimmedWork,
  workProblem,
  workWith,
  workWithout,
  type WorkAdding,
  type WorkAsked,
  type WorkEditing,
  type WorkEntry,
  type WorkLists,
  type WorkRemoving,
  type WorkStuck,
} from '@vikha/domain';
import { apartSaid, shownOf, type Answering, type Marked } from './answeredTasks.ts';
import { EntryChangedError, ListChangedError } from './conflict.ts';
import { FieldRefusedError } from './recording.ts';

/** Why a change to the statuses or types is refused. */
type WorkRefusal = 'empty' | 'taken' | 'ends' | WorkStuck['why'];

/** Each refusal in words, for whoever shows no words of their own for its kind. */
const REFUSED: Readonly<Record<WorkRefusal, string>> = {
  empty: 'It needs a name',
  taken: 'Another one in this list has this name',
  ends: 'Work must be able to start and to finish in the statuses of a type',
  last: 'It is the last one: tasks need a status to start with, one to finish with, and a type on every level',
  type: 'A type goes through it and could not start or finish without it',
};

/** A change to the statuses or types that would leave them unusable; what is wrong as a kind, beside the words. */
export class WorkRefusedError extends FieldRefusedError {
  readonly kind: WorkRefusal;
  /** The type that could not do without the status, by its id; null for any other refusal. */
  readonly type: string | null;

  /** The refusal of this kind, of this field of the change. */
  constructor(field: 'name' | 'means' | 'statuses' | 'id', kind: WorkRefusal, type: string | null = null) {
    super(field, REFUSED[kind]);
    this.kind = kind;
    this.type = type;
  }
}

/** The lists after a change, what the workspace's history says of it, and which tasks of a removed entry were shown. */
export interface WorkChanged extends Omit<Answering, 'to'> {
  readonly work: WorkLists;
  /** Every difference the change made, in one line; null when it made none. */
  readonly summary: string | null;
  /** The id of the entry it was made to; a type that only lost a removed status is not it. */
  readonly about: string;
  /** The id its tasks go to when it is removed; absent when nobody said, and for any other change. */
  readonly to?: string;
}

/** What a change names that is no more, as its refusal says it. */
const LISTS = 'The statuses and types';

/** What an entry of each list is called in the history. */
const NOUNS = { statuses: 'status', types: 'type' } as const;

/** An entry as the history names it: by its name, else by the word it is known by. */
function called({ list, entry }: WorkEntry): string {
  return `the ${NOUNS[list]} «${entry.name ?? entry.id}»`;
}

/** What an entry says, whatever order a type's statuses are named in. */
function said({ entry }: WorkEntry): string {
  return canonical('statuses' in entry ? { ...entry, statuses: entry.statuses?.toSorted() ?? null } : entry);
}

/**
 * Refuses a change sent on an entry that is no longer held as it was read.
 *
 * @throws EntryChangedError with the entry as it is now.
 */
function unchanged(held: WorkLists, was: WorkEntry): void {
  const now = heldAs(held, was);
  if (now === null || said(now) !== said(was)) throw new EntryChangedError(now?.entry ?? null);
}

/** The entry of this list held under the id; null when there is none. */
function heldAs(held: WorkLists, { list, entry }: WorkEntry): WorkEntry | null {
  if (list === 'types') {
    const type = held.types.find(({ id }) => id === entry.id);
    return type === undefined ? null : { list, entry: type };
  }
  const status = held.statuses.find(({ id }) => id === entry.id);
  return status === undefined ? null : { list, entry: status };
}

/**
 * The lists with the entry kept.
 *
 * @throws WorkRefusedError when its name or its statuses may not be kept; ListChangedError when it names a status that is
 * no more.
 */
function kept(held: WorkLists, about: WorkEntry): WorkLists {
  const { name, statuses } = workProblem(held, about);
  if (name !== undefined) throw new WorkRefusedError('name', name);
  const chosen = about.list === 'types' ? (about.entry.statuses ?? []) : [];
  if (chosen.some((id) => !held.statuses.some((status) => status.id === id))) throw new ListChangedError(LISTS);
  if (statuses !== undefined) throw new WorkRefusedError('statuses', statuses);
  return workWith(held, about);
}

/** Refuses what the workspace or a type cannot do without, as the field it is asked by. */
function refuseStuck(stuck: WorkStuck | null, field: 'means' | 'id'): void {
  if (stuck !== null) throw new WorkRefusedError(field, stuck.why, stuck.why === 'type' ? stuck.type : null);
}

/** The entry added, under its new id. */
function added(held: WorkLists, asked: WorkAdding, id: string): WorkChanged {
  const about: WorkEntry =
    asked.list === 'types'
      ? { list: 'types', entry: { ...asked.entry, id } }
      : { list: 'statuses', entry: { ...asked.entry, id } };
  return { work: kept(held, about), summary: `Added ${called(about)}`, about: id };
}

/** The entry as it was read, and as it is to be kept: a type stays on its level. */
function edited(asked: WorkEditing): readonly [WorkEntry, WorkEntry] {
  if (asked.list === 'types') {
    const { was, entry } = asked;
    return [
      { list: 'types', entry: was },
      { list: 'types', entry: trimmedWork({ ...was, ...entry }) },
    ];
  }
  const { was, entry } = asked;
  return [
    { list: 'statuses', entry: was },
    { list: 'statuses', entry: trimmedWork({ ...was, ...entry }) },
  ];
}

/** What an entry is to its tasks, whatever it is called: as it is compared, and as the history says it. */
function ruled({ entry }: WorkEntry): readonly [string, string] {
  if ('means' in entry) return [entry.means, `it means «${entry.means}» now`];
  const { statuses } = entry;
  const through = statuses === null ? 'every status' : 'other statuses';
  return [canonical(statuses?.toSorted() ?? null), `its tasks go through ${through} now`];
}

/** Everything that differs between the entry before and after, as the history says it. */
function difference(was: WorkEntry, now: WorkEntry): string {
  const isRenamed = now.entry.name !== was.entry.name;
  const named = isRenamed ? `Renamed ${called(was)} to «${now.entry.name ?? now.entry.id}»` : `Changed ${called(was)}`;
  const [[before], [after, words]] = [ruled(was), ruled(now)];
  return before === after ? named : `${named}: ${words}`;
}

/** The entry changed; the lists as they are held when it is sent as it is held. */
function changed(held: WorkLists, asked: WorkEditing): WorkChanged {
  const [was, now] = edited(asked);
  unchanged(held, was);
  const work = kept(held, now);
  if (now.list === 'statuses') refuseStuck(meaningStuck(held, now.entry), 'means');
  const about = was.entry.id;
  if (said(now) === said(was)) return { work: held, summary: null, about };
  return { work, summary: difference(was, now), about };
}

/**
 * Where the tasks of a removed entry go, as the history says it; nothing when the page named nowhere.
 *
 * @throws ListChangedError when they cannot go there: it is no more.
 */
function goingTo(held: WorkLists, was: WorkEntry, { to, ...shown }: Answering): string {
  if (to === null) return '';
  if (!removalTargets(held, was).includes(to)) throw new ListChangedError(LISTS);
  const target = [...held[was.list]].find(({ id }) => id === to);
  return `; its tasks go to «${target?.name ?? to}»${apartSaid(shown)}`;
}

/**
 * The entry removed.
 *
 * @remarks
 * What all its tasks get stands in its place, whether anybody was shown them or not: a type that went through a removed
 * status goes through that one. With none said, as when it has no task, the type only loses it.
 */
function removed(held: WorkLists, asked: WorkRemoving & Marked): WorkChanged {
  const was: WorkEntry =
    asked.list === 'types' ? { list: 'types', entry: asked.was } : { list: 'statuses', entry: asked.was };
  unchanged(held, was);
  const summary = `Removed ${called(was)}${goingTo(held, was, asked)}`;
  refuseStuck(removalStuck(held, was, asked.to), 'id');
  const work = workWithout(held, was, asked.to);
  return { work, summary, about: was.entry.id, ...(asked.to === null ? {} : { to: asked.to }), ...shownOf(asked) };
}

/**
 * The lists held with this one change made, `id` the id of an entry it adds, and its line in the history.
 *
 * @throws WorkRefusedError when the lists could not be worked by after it; EntryChangedError and ListChangedError
 * when it was made on what is no longer held.
 */
export function workChanged(held: WorkLists, asked: WorkAsked & Marked, id: string): WorkChanged {
  if (asked.action === 'work.add') return added(held, asked, id);
  return asked.action === 'work.edit' ? changed(held, asked) : removed(held, asked);
}

/**
 * The lists without the entries of these ids, those the example added: its types go first, then its statuses, but for one
 * a type that is left names and one work cannot start or finish without.
 */
export function withoutExample(held: WorkLists, example: readonly string[]): WorkLists {
  const isExample = ({ id }: { readonly id: string }): boolean => example.includes(id);
  const own = held.types.filter(isExample).reduce<WorkLists>((left, entry) => {
    const type: WorkEntry = { list: 'types', entry };
    return removalStuck(left, type) === null ? workWithout(left, type) : left;
  }, held);
  return own.statuses.filter(isExample).reduce<WorkLists>((left, entry) => {
    const status: WorkEntry = { list: 'statuses', entry };
    const isNamed = left.types.some(({ statuses }) => statuses?.includes(entry.id) === true);
    return isNamed || removalStuck(left, status) !== null ? left : workWithout(left, status);
  }, own);
}
