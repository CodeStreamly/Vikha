// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The links of a plan and the lines of its histories about them, as far as somebody is sent the tasks they name.
 *
 * @remarks
 * A link is read from a task sent whole. Its other task is named when it is sent too, by its name and dates alone
 * included; else that end is null, with whether the link still holds, which only the whole plan tells. A key no plan
 * holds is a tracker's own and stays; where no tracker names it, there is no such link for anybody.
 *
 * A line goes by where its other task stands today, and once it stands nowhere by where it stood last, or, of a line that
 * kept nothing, by a tracker's link of the plan to that key. One whose task is closed to the reader says only that there
 * was a link, its kind, by whom and when. The words said with it may name the task, and they are the whole save's: they
 * leave with no line of it, of whichever task, nor with a task it made. A plan already cut is cut again the
 * same way, and what it left out never comes back; cut for one project alone, it is no more believed of a task that is
 * gone, for where that one stood left with the first cut.
 *
 * @security every plan sent, the owner's too - no key, id or word leaves that tells of a task closed to the reader, and
 *   where a task stood leaves with no line
 */
import {
  isLinkOpen,
  linksIn,
  type GanttItem,
  type GanttPlan,
  type LinkChange,
  type LinkStood,
  type TaskLink,
} from '@vikha/domain';
import { without } from './recording.ts';

/** Where a task kept in Vikha stood last. */
export type StoodIn = Exclude<LinkStood, { readonly tracker: true }>;

/** What somebody is sent of the tasks of a plan. */
interface Sent {
  readonly items: readonly GanttItem[];
  /** The keys of those sent whole. */
  readonly whole: ReadonlySet<string>;
  /** Whether a task that is gone would be sent them, were it still where it stood. */
  readonly wouldBeSent: (stood: StoodIn) => boolean;
  /** Whether the plan is cut for some projects alone, whatever else its reader may know. */
  readonly isKeptWithin: boolean;
}

/** What a task a link names is to the reader: one they are sent, one closed to them, or one no plan holds. */
type End = 'sent' | 'closed' | 'nowhere';

/** A plan's links as they are asked about for one reader. */
interface Asked extends Pick<Sent, 'wouldBeSent' | 'isKeptWithin'> {
  /** What stands at the end of a link that names this key; one named by none is closed. */
  readonly endOf: (key: string | null) => End;
  readonly isWhole: (key: string | null) => boolean;
  /** The key the reader knows the task of this key by: the one it has now, unless they are told its former ones too. */
  readonly knownAs: (key: string | null) => string | null;
  /** Whether a tracker's link names this key beside a task the reader is sent. */
  readonly isTracked: (key: string) => boolean;
  readonly isOpen: (link: TaskLink) => boolean;
}

/** The keys that a tracker's links name beside a task the reader is sent. */
function trackedKeys(links: readonly TaskLink[], endOf: Asked['endOf']): Set<string | null> {
  const tracked = links.filter(({ tracker }) => tracker === true);
  const named = tracked.flatMap(({ from, to }) => [
    { key: to, beside: from },
    { key: from, beside: to },
  ]);
  return new Set(named.filter(({ beside }) => endOf(beside) === 'sent').map(({ key }) => key));
}

/** What is asked of the links of this plan for one who is sent so much of it. */
function askedOf(plan: GanttPlan, { items, whole, ...cut }: Sent): Asked {
  const linked = linksIn(plan);
  const sent = new Set(items.map(({ key }) => key));
  const endOf = (key: string | null): End => {
    if (key === null) return 'closed';
    const item = linked.item(key);
    if (item === undefined) return 'nowhere';
    return sent.has(item.key) ? 'sent' : 'closed';
  };
  const tracked = trackedKeys(plan.links, endOf);
  const isWhole = (key: string | null): boolean => {
    const item = linked.item(key);
    return item !== undefined && whole.has(item.key);
  };
  return {
    ...{ ...cut, endOf, isWhole, isTracked: (key) => tracked.has(key) },
    knownAs: (key) => (isWhole(key) ? key : (linked.item(key)?.key ?? key)),
    isOpen: (link) => isLinkOpen(linked, link),
  };
}

/** Whether there is such a link for the reader: one of its tasks is sent whole, and neither is nowhere but in Vikha. */
function isLinkSent({ from, to, tracker }: TaskLink, { endOf, isWhole }: Asked): boolean {
  const isNowhere = endOf(from) === 'nowhere' || endOf(to) === 'nowhere';
  return (isWhole(from) || isWhole(to)) && (!isNowhere || tracker === true);
}

/** The link as the reader is sent it: an end closed to them is null, and so is the id a tracker's link makes of its two. */
function linkSeen(link: TaskLink, { endOf, isOpen }: Asked): TaskLink {
  const { from, to } = link;
  const [isFromClosed, isToClosed] = [endOf(from) === 'closed', endOf(to) === 'closed'];
  if (!isFromClosed && !isToClosed) return link;
  const ends = { from: isFromClosed ? null : from, to: isToClosed ? null : to };
  return { ...link, ...ends, id: link.tracker === true ? null : link.id, closed: true, open: isOpen(link) };
}

/** Whether the reader may know the key of a task no plan holds that the line names. */
function isKnown({ stood, known }: LinkChange, key: string, asked: Asked): boolean {
  if (stood) return 'tracker' in stood || asked.wouldBeSent(stood);
  return (known === true && !asked.isKeptWithin) || asked.isTracked(key);
}

/** Whether the line names a task closed to the reader, or one they may not know of. */
function isClosed(line: LinkChange, asked: Asked): boolean {
  const key = line.from ?? line.to;
  const end = asked.endOf(key);
  return end === 'closed' || (end === 'nowhere' && key !== null && !isKnown(line, key, asked));
}

/** The line as the reader is sent it: with the key of its other task, or with nothing that is made of it. */
function lineSeen(line: LinkChange, asked: Asked): LinkChange {
  const told = without(line, ['stood']);
  if (isClosed(line, asked)) return { ...without(told, ['link']), from: null, to: null, closed: true };
  const named = { ...told, from: asked.knownAs(line.from), to: asked.knownAs(line.to) };
  return asked.endOf(line.from ?? line.to) === 'nowhere' ? { ...named, known: true } : named;
}

/** Who said what, and when: the same on every line one save writes. */
interface Said {
  readonly by: string | null;
  readonly at: string | null;
  readonly comment?: string | null;
}

/** The words of a save with whose they are and when, as one text; the same one for all that say nothing. */
const wordsOf = ({ by, at, comment = null }: Said): string =>
  comment === null ? '' : JSON.stringify([by, at, comment]);

/** The words of every save that wrote a line whose task is closed to the reader. */
function wordsClosed({ items }: GanttPlan, asked: Asked): ReadonlySet<string> {
  const lines = items.flatMap(({ history }) => history);
  return new Set(lines.filter((line) => line.field === 'link' && isClosed(line, asked)).map(wordsOf));
}

/** What was said, but for words the reader is not told. */
function saidOf<Line extends Said>(line: Line, closed: ReadonlySet<string>): Line {
  const words = wordsOf(line);
  return words !== '' && closed.has(words) ? { ...line, comment: null } : line;
}

/** The task with what its history and its making say as the reader is sent it. */
function itemSeen(item: GanttItem, asked: Asked, closed: ReadonlySet<string>): GanttItem {
  const history = item.history.map((line) => saidOf(line.field === 'link' ? lineSeen(line, asked) : line, closed));
  return { ...item, history, ...(item.made && { made: saidOf(item.made, closed) }) };
}

/** The plan as it is sent to them, its links and its histories naming only tasks they may know of. */
export function withLinksSeen(plan: GanttPlan, sent: GanttPlan, cut: Omit<Sent, 'items'>): GanttPlan {
  const asked = askedOf(plan, { ...cut, items: sent.items });
  const closed = wordsClosed(plan, asked);
  return {
    ...sent,
    links: plan.links.filter((link) => isLinkSent(link, asked)).map((link) => linkSeen(link, asked)),
    items: sent.items.map((item) => itemSeen(item, asked, closed)),
  };
}
