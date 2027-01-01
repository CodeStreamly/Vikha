// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the page sends of the tasks a person was shown before a status, a type or a priority goes: the keys of all of
 * them, and what those with an answer of their own get, validated strictly at the boundary.
 *
 * @remarks
 * What the page never makes is refused here as malformed: an answer for a task that was not shown, and one task shown
 * twice. Whether the tasks and the answers are still so is the rules' to say (`domain/answeredTasks.ts`).
 */
import type { TasksShown } from '@vikha/domain';
import { z } from 'zod';

/** The longest id of an entry of the workspace's lists. */
export const MAX_ID = 64;

/** The most a removal may take: the keys of ten thousand tasks, each with an answer of its own. */
export const MAX_REMOVAL = 2 * 1024 * 1024;

/** The longest key of a task. */
const MAX_KEY = 64;

/** The id of an entry of the workspace's lists. */
export const ID = z.string().min(1).max(MAX_ID);

/** Whether nothing stands in the list twice. */
export function isEachOnce(ids: readonly string[]): boolean {
  return new Set(ids).size === ids.length;
}

/** The key of a task. */
const KEY = z.string().min(1).max(MAX_KEY);

/** The tasks shown. */
const SEEN = z.array(KEY).refine(isEachOnce, 'each task once').exactOptional();

/** The tasks shown, what each is told to get being a status or a priority. */
export const SHOWN = { each: z.record(KEY, z.strictObject({ to: ID })).exactOptional(), seen: SEEN };

/** The tasks shown, what each is told to get being a type, and a status where the type has not its own. */
export const SHOWN_OF_TYPE = {
  each: z.record(KEY, z.strictObject({ to: ID, state: ID.exactOptional() })).exactOptional(),
  seen: SEEN,
};

/** What a body with an answer for a task that was not shown is refused with. */
export const NOT_SHOWN = 'an answer only for a task shown';

/** Whether every answer is for a task that was shown. */
export function isOfShown({ each = {}, seen = [] }: TasksShown): boolean {
  const shown = new Set(seen);
  return Object.keys(each).every((key) => shown.has(key));
}
