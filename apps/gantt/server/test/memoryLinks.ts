// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The links between the tasks kept in memory, one taken away kept too, as the database keeps them. */
import type { KeptLink, LinksWritten } from '../src/domain/keptLinks.ts';
import type { TasksHeld } from '../src/domain/ownTasks.ts';
import { makeFreshIds } from './links.ts';

/** A link, and whether it was taken away. */
interface Row {
  readonly link: KeptLink;
  readonly isGone: boolean;
}

/** The links in the order they were made, each new one under `link-1`, `link-2` and so on. */
export class MemoryLinks {
  #rows: readonly Row[] = [];
  readonly fresh = makeFreshIds();

  /** The links there are, and those taken away, as they are at this moment whatever is kept after it. */
  held(): Pick<TasksHeld, 'links' | 'linkGone'> {
    const rows = this.#rows;
    return {
      links: rows.filter(({ isGone }) => !isGone).map(({ link }) => link),
      linkGone: (id) => rows.find(({ link, isGone }) => isGone && link.id === id)?.link,
    };
  }

  /** Keep what a change makes of the links. */
  write({ made, removed, back }: LinksWritten): void {
    const isTaken = new Map([
      ...removed.map(({ id }) => [id, true] as const),
      ...back.map((id) => [id, false] as const),
    ]);
    const kept = this.#rows.map((row) => ({ ...row, isGone: isTaken.get(row.link.id) ?? row.isGone }));
    this.#rows = [...kept, ...made.map((link) => ({ link, isGone: false }))];
  }

  /** Name each task by what this answers for the key it had. */
  rename(called: (key: string) => string): void {
    this.#rows = this.#rows.map(({ link, isGone }) => ({
      link: { ...link, from: called(link.from), to: called(link.to) },
      isGone,
    }));
  }

  /** Delete the links of the task with this key, as they go with its row. */
  drop(key: string): void {
    this.#rows = this.#rows.filter(({ link }) => link.from !== key && link.to !== key);
  }
}
