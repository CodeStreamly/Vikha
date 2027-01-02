// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Whether a link may be made, taken away or put back by who asks, over the whole plan as it is at that moment.
 *
 * @remarks
 * A link by time changes the task that waits, so it takes the right to change that one; a link by meaning changes either.
 * Whoever makes a task links it by the right to make it.
 *
 * @security every link asked for - both its tasks are seen by who asks, and a refusal names none that is not: a hidden one
 *   is answered as one there is none of, and in a circle as null
 */
import {
  linkKindOf,
  linkRefusal,
  linksIn,
  takesLinks,
  type AskedLink,
  type LinkEnds,
  type LinkRefusal,
  type ReadLink,
} from '@vikha/domain';
import { taskNow, type LinkedNow, type LinkedTask } from './linkedNow.ts';
import { LinkRefusedError, type LinkOf, type LinkTurnedDown } from './linkRefusals.ts';
import type { Rights } from './rights.ts';
import type { TaskSight } from './taskPlaces.ts';
import { mayWithTask } from './taskRights.ts';

/** Who asks for a link, and the plan it is judged over. */
export interface Linking {
  readonly now: LinkedNow;
  readonly sight: TaskSight;
  readonly rights: Rights;
  /** The key of the task the same save makes; null for none. */
  readonly making: string | null;
}

/** The task of this key, one the asker sees. */
function seenIn({ now, sight }: Linking, key: string | null): LinkedTask | undefined {
  const task = taskNow(now, key);
  return task !== undefined && sight.isSeen(task.key) ? task : undefined;
}

/** Whether the asker is sent a link of this task: one is sent with either of its two sent whole. */
function isWhole({ sight }: Linking, task: LinkedTask | undefined): boolean {
  return task !== undefined && sight.isWhole(task);
}

/** Whether the asker is told the id of the link: a tracker's is made of both keys, so it goes with both of them alone. */
function isTold(linking: Linking, { tracker }: ReadLink, tasks: readonly (LinkedTask | undefined)[]): boolean {
  return tasks.some((task) => isWhole(linking, task)) && (tracker !== true || !tasks.includes(undefined));
}

/** Whether the asker may link the two so. */
function mayLink({ rights, making }: Linking, kind: string, [from, to]: readonly [LinkedTask, LinkedTask]): boolean {
  const may = ({ key, type, project, assignee }: LinkedTask): boolean =>
    key === making || mayWithTask(rights, 'change', { isOver: type === 'epic', project, assignee });
  return may(from) || (linkKindOf(kind)?.holds === undefined && may(to));
}

/** The refusal as the asker may know it: no task closed to them named, nor a link they are not sent. */
function toldTo(linking: Linking, refusal: LinkRefusal): LinkTurnedDown {
  if (refusal.kind === 'circle') {
    return { kind: 'circle', keys: refusal.keys.map((key) => seenIn(linking, key)?.key ?? null) };
  }
  if (refusal.kind !== 'twice') return { kind: refusal.kind };
  const { from, to } = refusal.link;
  const isSent = [from, to].some((key) => isWhole(linking, seenIn(linking, key)));
  return { kind: 'twice', ...(isSent ? { link: refusal.link } : {}) };
}

/** The two tasks of the link asked for, as the asker sees them. */
function seenEnds(linking: Linking, asked: LinkEnds, of?: LinkOf): readonly [LinkedTask, LinkedTask] {
  const [from, to] = [seenIn(linking, asked.from), seenIn(linking, asked.to)];
  if (from === undefined || to === undefined) throw new LinkRefusedError({ kind: 'gone' }, of);
  return [from, to];
}

/**
 * The link asked for, its tasks by the keys they have now; `of` says which one of a form's it is.
 *
 * @throws LinkRefusedError with the first of the reasons, in the order of `LinkWrong`, it may not be so for.
 */
export function linkAllowed(linking: Linking, asked: AskedLink, of?: LinkOf): LinkEnds {
  const { kind } = asked;
  const [from, to] = seenEnds(linking, asked, of);
  const barred = [from, to].find((task) => !takesLinks(task));
  if (barred !== undefined) throw new LinkRefusedError({ kind: 'gone', barred: barred.key }, of);
  const refusal = linkRefusal(linksIn(linking.now), asked, {
    mayLink: () => mayLink(linking, kind, [from, to]),
    isTracked: () => from.kind === undefined,
  });
  if (refusal !== null) throw new LinkRefusedError(toldTo(linking, refusal), of);
  return { kind, from: from.key, to: to.key };
}

/**
 * Refuses putting back a link there was: by all a new one is refused by, but for what its tasks have become since.
 *
 * @remarks
 * One that stood between them when a task became a milestone, or that waits in the tracker, was not taken away then; so it
 * may come back too.
 *
 * @throws LinkRefusedError.
 */
export function refusePuttingBack(linking: Linking, link: LinkEnds): void {
  const ends = seenEnds(linking, link);
  const refusal = linkRefusal(linksIn(linking.now), link, {
    mayLink: () => mayLink(linking, link.kind, ends),
    isTracked: () => false,
  });
  if (refusal !== null) throw new LinkRefusedError(toldTo(linking, refusal));
}

/** The two tasks of the link as the asker sees them; nothing where there is none to them, or a task of it is no more. */
function toldEnds(linking: Linking, link: ReadLink | undefined): readonly (LinkedTask | undefined)[] | undefined {
  if (link === undefined) return undefined;
  const keys = [link.from, link.to];
  const ends = keys.map((key) => seenIn(linking, key));
  const isThere = keys.every((key) => taskNow(linking.now, key) !== undefined);
  return isThere && isTold(linking, link, ends) ? ends : undefined;
}

/**
 * Refuses taking away a link that is there, or is no more; `of` says which one of a form's it is.
 *
 * @throws LinkRefusedError: `gone` for none, for one the asker is not sent and for a tracker's with a task closed to them,
 *   whose id they are not told since it is made of both keys; `forbidden` for one of a task closed to them or not theirs
 *   to change.
 */
export function refuseTaking(linking: Linking, link: ReadLink | undefined, of?: LinkOf): void {
  const ends = toldEnds(linking, link);
  if (link === undefined || ends === undefined) throw new LinkRefusedError({ kind: 'gone' }, of);
  const [from, to] = ends;
  if (from === undefined || to === undefined || !mayLink(linking, link.kind, [from, to])) {
    throw new LinkRefusedError({ kind: 'forbidden' }, of);
  }
}
