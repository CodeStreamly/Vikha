// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The links of the plan, those kept in Vikha and those a tracker keeps between its own tasks, and what each task blocks
 * and is blocked by, read from them.
 *
 * @remarks
 * A tracker says which of its tasks blocks which, on either of the two, and neither who said so nor when. Of two of its
 * tasks that are both read the blocking one is believed: the other may have been read before the link was taken away.
 */
import { isOver, keysAfter, keysBefore, linksIn, type GanttItem, type LinkEnds, type TaskLink } from '@vikha/domain';
import { START_AFTER_END, type KeptLink } from './keptLinks.ts';
import { without } from './recording.ts';
import type { SourcedTask } from './tasks.ts';

/** A link as the whole plan has it, both of its tasks named: one of them is closed to a reader only later. */
type PlannedLink = TaskLink & LinkEnds;

/** The tracker's word that one task waits for the end of another. */
function trackedLink(from: string, to: string): PlannedLink {
  return { id: `${from}>${to}`, kind: START_AFTER_END, from, to, by: null, at: null, tracker: true };
}

/**
 * What the tracker says of each of these tasks: whom it blocks, and the tasks not read that block it.
 *
 * @remarks
 * A plan that does not hold a task cannot tell that it has ended, so the link with one says that it holds nobody.
 */
function trackedLinks(tasks: readonly SourcedTask[], drawn: ReadonlySet<string>): PlannedLink[] {
  const read = new Set(tasks.map(({ item }) => item.key));
  const links = tasks.flatMap(({ item }) => {
    const { key, blocks, blockedBy = [] } = item;
    const freed = isOver(item) && !drawn.has(key) ? { open: false } : {};
    return [
      ...blocks.map((held) => ({ ...trackedLink(held, key), ...freed })),
      ...blockedBy.filter((blocker) => !read.has(blocker)).map((blocker) => trackedLink(key, blocker)),
    ];
  });
  const byId = new Map(links.map((link) => [link.id, link]));
  return [...byId.values()];
}

/** The links of a plan that holds these of the tasks read: those kept in Vikha as they were made, then the tracker's. */
export function plannedLinks(
  kept: readonly KeptLink[],
  tasks: readonly SourcedTask[],
  drawn: ReadonlySet<string>,
): PlannedLink[] {
  return [...kept.map((link) => ({ ...link })), ...trackedLinks(tasks, drawn)];
}

/**
 * The plan's items, each naming those it blocks and what blocks it, one the plan does not hold by its key alone.
 *
 * @remarks
 * Only a tracker's link names a task the plan does not hold: one kept in Vikha is sent to nobody then, and holds nobody.
 */
export function withBlockers(items: readonly GanttItem[], links: readonly PlannedLink[]): GanttItem[] {
  const held = new Set(items.map(({ key }) => key));
  const linked = linksIn({ items, links: links.filter(({ to, tracker }) => tracker === true || held.has(to)) });
  return items.map((item) => {
    const blockers = keysBefore(linked, item.key);
    const blocks = keysAfter(linked, item.key).filter((key) => linked.item(key) !== undefined);
    return { ...without(item, ['blockedBy']), blocks, ...(blockers.length === 0 ? {} : { blockedBy: blockers }) };
  });
}
