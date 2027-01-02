// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The links between tasks in words, for an agent: those of one task from its own side, and one as a sentence of its two. */
import { isLinkOpen, linkKindOf, linkSaid, linksIn, type GanttPlan, type TaskLink } from '@vikha/domain';

/** What a plan says of links in words. */
type Linked = Pick<GanttPlan, 'items' | 'links'>;

/** One link of a task, from its side. */
export interface LinkRead {
  /** What it is taken away by; null for a tracker's with a task closed to the reader. */
  readonly id: string | null;
  /** What this task is to the other. */
  readonly kind: string;
  /** The other task; null for one closed to the reader. */
  readonly key: string | null;
  readonly title: string | null;
  /** Whether it still holds the one that waits; absent on a link by meaning, which holds nobody. */
  readonly holds?: boolean;
  /** A tracker keeps it: it is changed there. */
  readonly tracker?: true;
}

/** The links of the task with this key, in the order the plan has them. */
export function linksRead(plan: Linked, key: string): LinkRead[] {
  const links = linksIn(plan);
  const titles = new Map<string | null, string>(plan.items.map((item) => [item.key, item.title]));
  return links.of(key).map(({ link, kind, side, other }) => ({
    ...{ id: link.id, kind: linkSaid(kind, side), key: other, title: titles.get(other) ?? null },
    ...(kind.holds === undefined ? {} : { holds: isLinkOpen(links, link) }),
    ...(link.tracker === true ? { tracker: true } : {}),
  }));
}

/** A task at the other end of a link as it is said: by its key, one closed to the reader by none. */
export const calledOrClosed = (key: string | null): string => key ?? 'a task closed to you';

/** The link as one line: its first task, its kind, its second. */
export function linkInWords({ kind, from, to }: TaskLink): string {
  const known = linkKindOf(kind);
  const said = known === undefined ? kind : linkSaid(known, 'from');
  return `${calledOrClosed(from)} ${said} ${calledOrClosed(to)}`;
}
