// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What the histories of two tasks say of a link between them that is made, put back or taken away. */
import type { LinkEnds, LinkSide, LinkStood } from '@vikha/domain';
import type { KeptLink, LinkLine } from './keptLinks.ts';
import { taskNow, type LinkedNow, type LinkedTask } from './linkedNow.ts';
import type { TaskLine } from './ownTasks.ts';
import type { ChangeMade } from './taskLines.ts';

/** What becomes of a link, and who does it. */
export interface LinkTurn {
  readonly link: LinkEnds & Pick<KeptLink, 'id'>;
  /** Whether it is there from now on: made or put back, not taken away. */
  readonly isThere: boolean;
  readonly made: ChangeMade;
}

/**
 * Where the task stands now, a tracker's too; null for one of no project, and for an invoice's, which not everybody who
 * sees its project may know of.
 *
 * @security whoever reads the line once the task is gone - by this alone is it told then who it was
 */
function stoodOf({ type, project, invoice }: LinkedTask): LinkStood | null {
  return project === null || invoice === true ? null : { type, project };
}

/** What the history of the task on this side says of its link with the other. */
function lineOf({ link, isThere, made }: LinkTurn, side: LinkSide, other: LinkedTask): LinkLine {
  return {
    ...{ field: 'link', link: link.id, kind: link.kind, name: null, side },
    ...{ from: isThere ? null : other.key, to: isThere ? other.key : null, stood: stoodOf(other) },
    ...made,
  };
}

/** The lines the histories of its two tasks get of the link; none for a task a tracker keeps. */
export function linkLines(now: Pick<LinkedNow, 'items'>, turn: LinkTurn): TaskLine[] {
  const [from, to] = [taskNow(now, turn.link.from), taskNow(now, turn.link.to)];
  if (from === undefined || to === undefined) return [];
  return [
    { key: from.key, kind: from.kind, change: lineOf(turn, 'from', to) },
    { key: to.key, kind: to.kind, change: lineOf(turn, 'to', from) },
  ].flatMap(({ kind, ...line }) => (kind === undefined ? [] : [line]));
}
