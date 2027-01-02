// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The links between the tasks of a server in memory, for the page's tests: each act is a line in the history of both tasks. */
import type { LinkEdits, TaskLink } from '../../design-system/index.d.ts';
import type { WindowTask } from '../src/application/ownTaskChange.ts';
import type { LinkChanging, SavedLink, SavedLinks } from '../src/application/taskLinks.ts';
import { LinkRefusedError } from '../src/application/taskRefusals.ts';

/** The two tasks of a link and its kind, as they are asked for. */
type Ends = Pick<TaskLink, 'kind' | 'from' | 'to'>;

/** A line of a task's history. */
type Line = WindowTask['history'][number];

/** One task begins after the end of another, as Dana linked them in December; `over` says any of it otherwise. */
export function makeLink(over: Partial<TaskLink> = {}): TaskLink {
  const made = { by: 'dev-1', at: '2026-12-03T14:05' };
  return { id: 'link-1', kind: 'startAfterEnd', from: 'AC-1', to: 'AC-4', ...made, ...over };
}

/** The line this act on a link leaves in the history of the task at one side of it. */
function lineOf({ id, kind, from, to, by, at }: TaskLink, side: 'from' | 'to', isGone: boolean): Line {
  const other = side === 'from' ? to : from;
  const about = { field: 'link', ...(id !== null && { link: id }), kind, name: null, side } as const;
  return { ...about, from: isGone ? other : null, to: isGone ? null : other, by, at: at ?? '' };
}

/** The links of a server, over its tasks. */
export class FakeLinks {
  readonly #tasks: Map<string, WindowTask>;
  /** Every link ever made, by its id. */
  readonly #made = new Map<string, TaskLink>();
  readonly #gone = new Set<string>();

  /** No link yet between these tasks. */
  constructor(tasks: Map<string, WindowTask>) {
    this.#tasks = tasks;
  }

  /** The links there are. */
  all(): TaskLink[] {
    return [...this.#made.values()].filter(({ id }) => !this.#gone.has(id ?? ''));
  }

  /** Make a link; two tasks linked already are refused with the link they have. */
  make({ kind, from, to }: Ends): SavedLink {
    const had = this.all().find((link) => [link.from, link.to].sort().join() === [from, to].sort().join());
    if (had !== undefined) throw new LinkRefusedError('twice', 'They are linked already', { link: had });
    const link = makeLink({ id: `link-${String(this.#made.size + 1)}`, kind, from, to });
    this.#made.set(link.id ?? '', link);
    return this.#noted(link, false);
  }

  /** Take a link away, or put it back under its id. */
  turn(id: string, action: LinkChanging['action']): SavedLink {
    const link = this.#made.get(id);
    if (link === undefined) throw new LinkRefusedError('gone', 'This link is no longer here');
    const isGone = action === 'link.remove';
    if (isGone) this.#gone.add(id);
    else this.#gone.delete(id);
    return this.#noted(link, isGone);
  }

  /** What the save of a task's form does with its links: the task itself is `self` in them. */
  edit(key: string, { add, remove }: LinkEdits): SavedLinks {
    const named = (end: string | null): string | null => (end === 'self' ? key : end);
    const made = add.map((ends) => this.make({ ...ends, from: named(ends.from), to: named(ends.to) }));
    const gone = remove.map((id) => this.turn(id, 'link.remove'));
    const moved = [...made, ...gone].flatMap((saved) => saved.moved).filter((task) => task.key !== key);
    return { made: made.map(({ link }) => link), removed: remove, moved };
  }

  /** Both tasks of the link with its line, kept so. */
  #noted(link: TaskLink, isGone: boolean): SavedLink {
    const moved = (['from', 'to'] as const).flatMap((side) => {
      const task = this.#tasks.get(link[side] ?? '');
      if (task === undefined) return [];
      const noted = { ...task, history: [...task.history, lineOf(link, side, isGone)] };
      this.#tasks.set(task.key, noted);
      return [noted];
    });
    return { link, moved };
  }
}
