// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Why two tasks cannot be linked so: the circle the link would close, the link they have already, and the one order the
 * reasons are asked in.
 *
 * @remarks
 * The design system's `GanttLinks`: `circle`, `twice`, `takes` and `refusal`. A circle is counted on the beginnings and the
 * ends of tasks, not on tasks alone: an end waits for its own beginning, and a link makes the end it holds wait for the one
 * that frees it. Only what could then never move is a circle. A finished task counts as any other, for it may be opened
 * again. The end of a task waits for the end of each of its sub-tasks, and a sub-task begins no earlier than its task; a
 * milestone is no such whole.
 */
import { linkKindOf } from './linkKinds.ts';
import type { LinkEnds, LinkMoment, LinkWrong } from './links.ts';
import type { LinkedItem, PlanLinks, ReadLink } from './planLinks.ts';

/** A link asked about; its id is said where the plan has it already, so it is not weighed against itself. */
export interface AskedLink extends LinkEnds {
  readonly id?: string;
}

/** What only the server knows of a link asked about, its tasks named by their present keys. */
export interface LinkRights {
  /** Whether the person may make it. */
  readonly mayLink: (ends: LinkEnds) => boolean;
  /** Whether a tracker keeps the task, so that Vikha cannot make it wait. */
  readonly isTracked: (key: string) => boolean;
}

/** Why a link is not made: with the link the two have already, or with the tasks of the circle from the one that waits. */
export type LinkRefusal =
  | { readonly kind: Exclude<LinkWrong, 'twice' | 'circle'> }
  | { readonly kind: 'twice'; readonly link: ReadLink }
  | { readonly kind: 'circle'; readonly keys: readonly string[] };

/** The beginning or the end of a task. */
interface Moment {
  readonly key: string;
  readonly end: LinkMoment;
}

/** A moment reached while a circle is looked for, and the one that waits for it. */
interface Step extends Moment {
  readonly by: Step | null;
}

/** Whether links are made on the task at all: not on a milestone, an invoice's row or ongoing work. */
export function takesLinks({ type, ...marks }: Pick<LinkedItem, 'type' | 'invoice' | 'loe'>): boolean {
  return type !== 'epic' && marks.invoice !== true && marks.loe !== true;
}

/** The link the two tasks have already: by time any one, by meaning one of the same kind and side; null for none. */
export function linkTwice(links: PlanLinks, asked: AskedLink): ReadLink | null {
  const isByTime = linkKindOf(asked.kind)?.holds !== undefined;
  const found = links.of(asked.from).find(({ link, kind, side, other }) => {
    if (other !== asked.to || link.id === asked.id) return false;
    return isByTime ? kind.holds !== undefined : kind.id === asked.kind && (kind.same === true || side === 'from');
  });
  return found?.link ?? null;
}

/** Whether a task stands in another at any level. */
function isInside(links: PlanLinks, key: string, whole: string): boolean {
  const above = new Set<string | null>([key]);
  for (const at of above) {
    const { parent = null, epic = null } = links.item(at) ?? {};
    above.add(parent).add(epic);
  }
  return above.has(whole);
}

/** What this moment waits for in the task itself and in what it is tied to: its beginning and its parts, or its whole. */
function tiedTo(links: PlanLinks, { key, end }: Moment): Moment[] {
  if (end === 'end') return [{ key, end: 'start' }, ...links.parts(key).map((part): Moment => ({ key: part, end }))];
  const whole = links.whole(key);
  return whole === undefined ? [] : [{ key: whole, end }];
}

/** What this moment waits for by the links of its task, the one asked about left out. */
function linkedTo(links: PlanLinks, { key, end }: Moment, asked: AskedLink): Moment[] {
  return links.of(key).flatMap(({ link, kind, side, other }): Moment[] => {
    if (side === 'to' || other === null || link.id === asked.id) return [];
    return kind.holds === end ? [{ key: other, end: kind.until }] : [];
  });
}

/** The tasks on the way to this step, a task whose two moments follow each other once. */
function keysTo({ key, by }: Step): string[] {
  const before = by === null ? [] : keysTo(by);
  return before.at(-1) === key ? before : [...before, key];
}

/** The steps of everything a moment waits for, the nearest first, each moment once. */
function* stepsFrom(links: PlanLinks, first: Moment, asked: AskedLink): Generator<Step> {
  const steps: Step[] = [{ ...first, by: null }];
  const seen = new Set<string>();
  for (const step of steps) {
    const name = `${step.end} ${step.key}`;
    if (seen.has(name)) continue;
    seen.add(name);
    yield step;
    steps.push(...[...linkedTo(links, step, asked), ...tiedTo(links, step)].map((next) => ({ ...next, by: step })));
  }
}

/** The tasks of the circle the link would close, from the one that waits; null for none, as for any link by meaning. */
export function linkCircle(links: PlanLinks, asked: AskedLink): string[] | null {
  const { from, to } = asked;
  const kind = linkKindOf(asked.kind);
  if (kind?.holds === undefined) return null;
  if (isInside(links, from, to) || isInside(links, to, from)) return [from, to];
  for (const step of stepsFrom(links, { key: to, end: kind.until }, asked)) {
    if (step.key === from && step.end === kind.holds) return [from, ...keysTo(step).slice(0, -1)];
  }
  return null;
}

/** Why the plan itself refuses a link of two of its tasks; null when it does not. */
function refusedByPlan(links: PlanLinks, asked: AskedLink): LinkRefusal | null {
  const link = linkTwice(links, asked);
  if (link !== null) return { kind: 'twice', link };
  const keys = linkCircle(links, asked);
  return keys === null ? null : { kind: 'circle', keys };
}

/**
 * Why the link is not made, the first of the reasons in the order of `LinkWrong`; null when it may be.
 *
 * @remarks
 * A task asked by a key it had is taken by the present one. `own`, between `self` and `twice`, is never answered yet: no
 * task of no project, nor of a board, is in a plan.
 */
export function linkRefusal(links: PlanLinks, asked: AskedLink, rights: LinkRights): LinkRefusal | null {
  const kind = linkKindOf(asked.kind);
  const [from, to] = [links.item(asked.from), links.item(asked.to)];
  if (kind === undefined || from === undefined || to === undefined) return { kind: 'gone' };
  const ends = { ...asked, from: from.key, to: to.key };
  if (!rights.mayLink(ends)) return { kind: 'forbidden' };
  if (kind.holds !== undefined && rights.isTracked(from.key)) return { kind: 'tracker' };
  return from === to ? { kind: 'self' } : refusedByPlan(links, ends);
}
