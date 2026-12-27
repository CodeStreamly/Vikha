// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Which thread of a task's comments an answer stands in. */
import type { ItemComment } from '@vikha/domain';

/**
 * The id of the first comment of the thread that has the one answered; null when none is answered, or nobody knows it:
 * the comment then starts a thread of its own, so none is ever lost.
 */
export function threadOf(comments: readonly ItemComment[], to: string | undefined): string | null {
  const answered = comments.find(({ id }) => id === to);
  return answered === undefined ? null : (answered.to ?? answered.id);
}
