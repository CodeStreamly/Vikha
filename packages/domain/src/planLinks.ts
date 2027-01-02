// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The links of a plan read from a task's side: what still holds it, what it holds itself, and the tasks it begins after
 * the end of.
 *
 * @remarks
 * The design system's `GanttLinks`: `open`, `waits`, `holding`, `before` and `after`. A canceled task frees what waits for
 * it as a finished one does. A link of a kind Vikha does not bring is not read at all.
 */
import { linkKindOf, type ReadyLinkKind } from './linkKinds.ts';
import type { LinkMoment, LinkSide, TaskLink } from './links.ts';
import { listedBy } from './listedBy.ts';
import type { GanttItem, GanttPlan } from './plan.ts';
import { isUnbegunNow, workBegan, type WorkStanding } from './workBegan.ts';

/** What of a task the links read. */
export type LinkedItem = WorkStanding &
  Pick<GanttItem, 'key' | 'type' | 'parent' | 'epic' | 'cat' | 'formerKeys' | 'invoice' | 'loe'>;

/** What of a link is read: all but the agent that made it, so the page passes the design system's own as it is. */
export type ReadLink = Omit<TaskLink, 'agent'>;

/** What of a plan its links read. */
export interface LinkedPlan {
  readonly items: readonly LinkedItem[];
  readonly links: readonly ReadLink[];
}

/** A link as one of its tasks has it. */
export interface LinkSeen {
  readonly link: ReadLink;
  readonly kind: ReadyLinkKind;
  /** The task it is read from, and which of the two that one is; null for one closed to the reader. */
  readonly key: string | null;
  readonly side: LinkSide;
  /** The task at the other end; null for one closed to the reader. */
  readonly other: string | null;
}

/** A plan's links read once: its tasks by their keys, and the links of each. */
export interface PlanLinks {
  /** The task of this key, else the one that had it before; undefined for none, or one the plan does not hold. */
  readonly item: (key: string | null) => LinkedItem | undefined;
  /** The task's links from its own side, in the order the plan has them. */
  readonly of: (key: string) => readonly LinkSeen[];
  /** The task a sub-task is a part of; undefined for any other, and for one right under a milestone, which begins by itself. */
  readonly whole: (key: string) => string | undefined;
  /** The sub-tasks that are parts of a task. */
  readonly parts: (key: string) => readonly string[];
  /** Sorts keys: the plan's own in its order, a former key, one from outside by its number, and last a closed end. */
  readonly compare: (one: string | null, other: string | null) => number;
}

/** What holds a task, or what it holds, by the end that is held. */
export type HeldEnds = Readonly<Record<LinkMoment, readonly LinkSeen[]>>;

/** Finds a task by its key, else by one it had. */
function finderOf(items: readonly LinkedItem[]): PlanLinks['item'] {
  const former = items.flatMap((item) => item.formerKeys?.map((key) => [key, item] as const) ?? []);
  const byKey = new Map<string | null, LinkedItem>(former);
  for (const item of items) byKey.set(item.key, item);
  return (key) => byKey.get(key);
}

/** A link from both its sides; from neither where its kind is not known. */
function sidesOf(link: ReadLink): LinkSeen[] {
  const { from, to } = link;
  const kind = linkKindOf(link.kind);
  if (kind === undefined) return [];
  return [
    { link, kind, key: from, side: 'from', other: to },
    { link, kind, key: to, side: 'to', other: from },
  ];
}

/** A sub-task and the task it is a part of. */
interface Part {
  readonly key: string;
  readonly whole: string;
}

/** The sub-tasks that are parts of a task, in the plan's order. */
function partsIn(items: readonly LinkedItem[], item: PlanLinks['item']): Part[] {
  return items.flatMap(({ key, type, parent }) => {
    const whole = type === 'subtask' ? item(parent) : undefined;
    return whole === undefined || whole.type === 'epic' ? [] : [{ key, whole: whole.key }];
  });
}

/** Puts the keys of tasks in the order `PlanLinks.compare` tells. */
function ordering(items: readonly LinkedItem[], item: PlanLinks['item']): PlanLinks['compare'] {
  const places = new Map(items.map(({ key }, at) => [key, at]));
  const rank = (key: string | null): number => {
    if (key === null) return items.length + 2;
    return places.get(key) ?? (item(key) === undefined ? items.length + 1 : items.length);
  };
  return (one, other) => rank(one) - rank(other) || String(one).localeCompare(String(other), 'en', { numeric: true });
}

/** The plan's links, read once. */
export function linksIn({ items, links }: LinkedPlan): PlanLinks {
  const item = finderOf(items);
  const parts = partsIn(items, item);
  const wholes = new Map(parts.map(({ key, whole }) => [key, whole]));
  const partsOf = listedBy(parts, ({ whole }) => [whole]);
  return {
    item,
    of: listedBy(links.flatMap(sidesOf), ({ key }) => [key]),
    whole: (key) => wholes.get(key),
    parts: (key) => partsOf(key).map((part) => part.key),
    compare: ordering(items, item),
  };
}

/** The links left in a plan that keeps these of its tasks alone: each with one of them, whether or not it keeps the other. */
export function linksAmong({ links }: Pick<GanttPlan, 'links'>, kept: ReadonlySet<string | null>): TaskLink[] {
  return links.filter(({ from, to }) => kept.has(from) || kept.has(to));
}

/** Whether the task is finished or canceled; a tracker may give a status that stands for a finished one any category. */
export function isOver({ status, cat }: Pick<LinkedItem, 'status' | 'cat'>): boolean {
  return cat === 'done' || status === 'Done' || status === 'Canceled';
}

/**
 * Whether a link still holds the task that waits; one by meaning never does.
 *
 * @remarks
 * Of an end closed to the reader only what was sent with the link is known. A task no plan holds is taken as not finished
 * where a tracker names it, until the link says it is free, and is no task at all where nobody does.
 */
export function isLinkOpen({ item }: Pick<PlanLinks, 'item'>, { kind, to, open, tracker }: ReadLink): boolean {
  const until = linkKindOf(kind)?.until;
  if (until === undefined) return false;
  if (to === null) return open === true;
  const other = item(to);
  if (other === undefined) return tracker === true && open !== false;
  return !isOver(other) && (until === 'end' || !workBegan(other));
}

/** The open links that hold this task's start or its end, either when none is said, in the plan's order. */
export function waitsOf(links: PlanLinks, key: string, moment?: LinkMoment): LinkSeen[] {
  const holding = links.of(key).filter(({ link, kind, side }) => {
    const isAsked = moment === undefined || kind.holds === moment;
    return side === 'from' && isAsked && isLinkOpen(links, link);
  });
  return holding.sort((one, other) => links.compare(one.other, other.other));
}

/** Whether a link holds the task at its other end: one that is over waits for nothing, nor does a beginning that has come. */
function isHolding(links: PlanLinks, { link, kind, side, other }: LinkSeen): boolean {
  if (side === 'from' || !isLinkOpen(links, link)) return false;
  if (other === null) return true;
  const waiting = links.item(other);
  return waiting !== undefined && !isOver(waiting) && (kind.holds === 'end' || isUnbegunNow(waiting));
}

/** The links by which this task holds others now, apart those whose start and those whose end it holds. */
export function holdsOf(links: PlanLinks, key: string): HeldEnds {
  const holding = links.of(key).filter((seen) => isHolding(links, seen));
  return {
    start: holding.filter(({ kind }) => kind.holds === 'start'),
    end: holding.filter(({ kind }) => kind.holds === 'end'),
  };
}

/** The tasks at the other ends of the links that say one begins after the other has ended, each once. */
function keysInTurn(links: PlanLinks, key: string, from: LinkSide): string[] {
  const inTurn = links
    .of(key)
    .filter(({ kind, side }) => side === from && kind.holds === 'start' && kind.until === 'end');
  return [...new Set(inTurn.flatMap(({ other }) => other ?? []))];
}

/** The tasks this one begins after the end of, whatever they stand in, in the plan's order: what the plan's days read. */
export function keysBefore(links: PlanLinks, key: string): string[] {
  return keysInTurn(links, key, 'from').sort(links.compare);
}

/** The tasks that begin after the end of this one, in the order their links were made. */
export function keysAfter(links: PlanLinks, key: string): string[] {
  return keysInTurn(links, key, 'to');
}
