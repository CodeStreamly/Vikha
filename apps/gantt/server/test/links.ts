// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Test data of the links between two tasks: one that waits, its line in a history, and what a change of links keeps.
 *
 * @remarks
 * The defaults are pinned by `test/smoke/linkFactories.test.ts`.
 */
import type { TaskLink } from '@vikha/domain';
import type { KeptLink, LinkLine, LinksWritten } from '../src/domain/keptLinks.ts';
import { LinkTurns } from '../src/domain/linkTurns.ts';
import type { TasksHeld } from '../src/domain/ownTasks.ts';
import { makeChangeMade, makeHeldTasks, makeTaskSaver, NOW } from './ownTasks.ts';

/** The third task waits for the end of the second, said by pm-1 now. */
export const makeKeptLink = (over: Partial<KeptLink> = {}): KeptLink => ({
  ...{ id: 'link-1', kind: 'startAfterEnd', from: 'ACME-3', to: 'ACME-2' },
  ...{ by: 'pm-1', at: NOW },
  ...over,
});

/** The link by which a tracker says that the first of these tasks waits for the end of the second. */
export const makeTrackedLink = (from: string, to: string): TaskLink => ({
  ...{ id: `${from}>${to}`, kind: 'startAfterEnd', from, to },
  ...{ by: null, at: null, tracker: true },
});

/** The line of that link made, in the history of the task that waits. */
export const makeLinkLine = (over: Partial<LinkLine> = {}): LinkLine => ({
  ...{ field: 'link', link: 'link-1', kind: 'startAfterEnd', name: null },
  ...{ side: 'from', from: null, to: 'ACME-2', stood: { type: 'task', project: 'harbor' } },
  ...makeChangeMade(),
  ...over,
});

/** A change that touches no link but those named here. */
export const makeLinksWritten = (over: Partial<LinksWritten> = {}): LinksWritten => ({
  made: [],
  removed: [],
  back: [],
  ...over,
});

/** Ids nothing has yet: link-1, link-2 and so on. */
export function makeFreshIds(): () => string {
  let count = 0;
  return () => {
    count += 1;
    return `link-${String(count)}`;
  };
}

/** The links of a save of the third task that changes nothing else, by pm-1 now unless another saves, for no reason said. */
export function makeTurns(
  held: TasksHeld = makeHeldTasks(),
  saver = makeTaskSaver(),
  comment: string | null = null,
): LinkTurns {
  const written = { about: 'ACME-3', tasks: [], lines: [] };
  return new LinkTurns({ held, written, saver, fresh: makeFreshIds() }, comment);
}
