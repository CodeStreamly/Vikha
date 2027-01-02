// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The keys of all the tasks a save says its task blocks, the way in of before links, turned into the links to make and to
 * take away: of the kind whose first task waits for the end of the second, and of no other.
 *
 * @security every key held already - a task the asker does not see stays held, and its key is not told
 */
import type { LinkEdits } from '@vikha/domain';
import { START_AFTER_END } from './keptLinks.ts';
import { taskNow } from './linkedNow.ts';
import type { Linking } from './linkRights.ts';
import { TaskMovedOnError } from './taskRefusals.ts';

/** All the tasks one is to block, by their keys, in place of those it did, and those its asker read there, if they say. */
export interface BlocksAsked {
  readonly was?: readonly string[];
  readonly now: readonly string[];
}

/** Whether the two hold the same, in whatever order. */
function isSame(one: ReadonlySet<string>, other: ReadonlySet<string>): boolean {
  return one.size === other.size && [...one].every((key) => other.has(key));
}

/**
 * What the keys ask of the links of the task with this key.
 *
 * @throws TaskMovedOnError when the tasks it blocks are neither those read nor those asked.
 */
export function editsOfBlocks({ now, sight }: Linking, key: string, { was, now: asked }: BlocksAsked): LinkEdits {
  const present = (keys: readonly string[]): Set<string> => new Set(keys.map((one) => taskNow(now, one)?.key ?? one));
  const theirs = now.links.flatMap(({ id, kind, from, to }) =>
    kind === START_AFTER_END && to === key && from !== null && id !== null && sight.isSeen(from) ? [{ id, from }] : [],
  );
  const [held, wanted] = [new Set(theirs.map(({ from }) => from)), present(asked)];
  if (was !== undefined && !isSame(held, wanted) && !isSame(held, present(was))) throw new TaskMovedOnError(key);
  return {
    add: [...wanted].filter((from) => !held.has(from)).map((from) => ({ kind: START_AFTER_END, from, to: key })),
    remove: theirs.filter(({ from }) => !wanted.has(from)).map(({ id }) => id),
  };
}
