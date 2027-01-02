// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A change of the workspace's statuses, types and priorities as GanttApp's forms tell it, and the parts of it every list
 * is read by.
 *
 * @remarks
 * Written out here over the shared domain's entries and not taken from GanttApp's own types, whose entries also say what
 * the server does not keep.
 */
import type { LinkKind, TaskAnswer, TasksShown, WorkPriority, WorkStatus, WorkType } from '@vikha/domain';

/** What a set of types and statuses, of the workspace or given to a project, is refused with. */
export const NO_SETS = 'Vikha does not keep sets of types and statuses yet';

/** The lists whole, as GanttApp would have them after the change; no priorities where the page was told none. */
export interface WindowWork {
  readonly statuses: readonly WorkStatus[];
  readonly types: readonly WorkType[];
  /** The most important first. */
  readonly priorities?: readonly WorkPriority[];
  /** The id of the one a new task gets. */
  readonly priority?: string;
}

/** An entry of a list the server does not keep: a field of the tasks, or a set of types. */
interface Unkept {
  readonly id: string;
  readonly name: string;
  readonly types: readonly unknown[] | null;
}

/** An entry as GanttApp's form was opened on it. */
export type WindowEntry = WorkStatus | WorkType | WorkPriority | LinkKind | Unkept;

/** The tasks a person was shown before an entry went, as GanttApp tells them. */
interface WindowShown {
  /** Those with an answer of their own, by their keys. */
  readonly each?: Readonly<Record<string, TaskAnswer>>;
  /** The keys of all of them; of another change, the entry its form was opened on, or the ids as they stood. */
  readonly seen?: WindowEntry | readonly string[] | null;
}

/** One change of the lists as GanttApp tells it. */
export interface WindowWorkChange extends WindowShown {
  readonly action:
    | `work.${'add' | 'edit' | 'remove'}`
    | `set.${'add' | 'edit' | 'remove'}`
    | `priority.${'add' | 'edit' | 'move' | 'remove'}`
    | `linkKind.${'add' | 'edit' | 'remove' | 'restore'}`;
  readonly list: 'statuses' | 'types' | 'fields' | 'sets' | 'priorities' | 'links';
  readonly id: string;
  /** Of a priority added or changed: the person said in its form that a new task gets it. */
  readonly first?: true;
  /** The ids as they stand after a move. */
  readonly order?: readonly string[];
  /** How many tasks the person was told a removal gives another entry. */
  readonly n?: number;
  /** Where the removed one's tasks go; null when it had none. */
  readonly to?: string | null;
  /** The removed entry as its form was opened on it. */
  readonly was?: WindowEntry;
  readonly by?: string | null;
  readonly comment: string;
  readonly summary: string;
}

/** The entry to be kept, its name as the server spells it: an accented letter one way; undefined when the lists have none. */
export function wantedIn<Entry extends { readonly id: string; readonly name: string | null }>(
  entries: readonly Entry[],
  id: string,
): Entry | undefined {
  const wanted = entries.find((entry) => entry.id === id);
  return wanted && { ...wanted, name: wanted.name?.normalize('NFC') ?? null };
}

/** Whether what a form saw is ids or keys, not an entry. */
function isListed(seen: WindowShown['seen']): seen is readonly string[] {
  return Array.isArray(seen);
}

/** The ids or keys a form saw; null when it saw an entry, or nothing. */
export function idsSeen({ seen }: WindowShown): readonly string[] | null {
  return isListed(seen) ? seen : null;
}

/** The entry a form was opened on; null when it was opened on none. */
export function entrySeen({ seen }: WindowShown): WindowEntry | null {
  return isListed(seen) ? null : (seen ?? null);
}

/** What one task gets in place of a status or a priority: the entry alone. */
export const toAlone = ({ to }: TaskAnswer): TaskAnswer => ({ to });

/** The tasks shown as the server takes them, each answer as `answerOf` reads it; nothing when nobody was shown any. */
export function shownIn(told: WindowShown, answerOf: (answer: TaskAnswer) => TaskAnswer): TasksShown {
  const [{ each }, seen] = [told, idsSeen(told)];
  const answers = Object.entries(each ?? {}).map(([key, answer]) => [key, answerOf(answer)] as const);
  return { ...(each && { each: Object.fromEntries(answers) }), ...(seen && { seen }) };
}
