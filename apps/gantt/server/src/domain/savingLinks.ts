// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The links a save changes, one alone or those of a task's form, kept with the lines both tasks of each get.
 *
 * @security every save of links - by the keys a form says and by its links alike, each goes through the same judging
 */
import type { LinkEdits, LinkEnds } from '@vikha/domain';
import { editsOfBlocks, type BlocksAsked } from './blocksAsked.ts';
import { LinkTurns, type LinksSaving } from './linkTurns.ts';
import type { TasksWritten } from './ownTasks.ts';

/** How the links of a form call its own task. */
const SELF = 'self';

/** What a form says of the links of its task; `blocks` the way in of before links. */
export interface LinksAsked extends Partial<LinkEdits> {
  readonly blocks?: BlocksAsked | undefined;
}

/** What a save of a task asks of its links beside its form; absent when nothing. */
export interface LinksSaid {
  readonly links?: LinksAsked | undefined;
}

/** A link to make, and why. */
export interface LinkAdding {
  readonly link: LinkEnds;
  readonly comment: string | null;
}

/** A link to take away or to put back, and why. */
export interface LinkChanging {
  readonly action: 'link.remove' | 'link.restore';
  readonly comment: string | null;
}

/** Make of these links those the save has not made already. */
function makeLacking(turns: LinkTurns, asked: readonly LinkEnds[]): void {
  const isMade = ({ kind, from, to }: LinkEnds): boolean =>
    turns.over.now.links.some((link) => link.kind === kind && link.from === from && link.to === to);
  for (const ends of asked) if (!isMade(ends)) turns.make(ends);
}

/**
 * Change what the form of the task with this key says of its links: those less, then those more.
 *
 * @remarks
 * The keys it blocks are read over the links as they were before this form, as whoever wrote them read them.
 */
function turnForm(turns: LinkTurns, key: string, { add = [], remove = [], blocks }: LinksAsked): void {
  const called = (end: string): string => (end === SELF ? key : end);
  const keys = blocks === undefined ? { add: [], remove: [] } : editsOfBlocks(turns.over, key, blocks);
  for (const id of remove) turns.take(id, id);
  for (const [at, { kind, from, to }] of add.entries()) turns.make({ kind, from: called(from), to: called(to) }, at);
  for (const id of keys.remove) turns.take(id);
  makeLacking(turns, keys.add);
}

/**
 * What the save of a task keeps with the links its form asks for, for the same reason.
 *
 * @throws LinkRefusedError saying which one of the form's it is; TaskMovedOnError when the tasks it blocks changed since.
 */
export function withLinks(
  saving: LinksSaving & { readonly written: TasksWritten },
  { links, comment }: LinksSaid & { readonly comment: string | null },
): TasksWritten {
  if (links === undefined) return saving.written;
  const turns = new LinkTurns(saving, comment);
  const { about } = saving.written;
  turnForm(turns, about, links);
  return { ...turns.written(), about };
}
