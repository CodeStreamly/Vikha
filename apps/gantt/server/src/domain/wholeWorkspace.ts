// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What belongs to the whole workspace and to no single project of it: changed only by a person who sees every project.
 *
 * @security every change of what all projects share - one limited to some projects is refused, whatever their right to
 *   the settings
 */
import type { Rights } from './rights.ts';
import { OutOfReachError } from './seen.ts';
import { isWorkOpen } from './seenItems.ts';

/**
 * Refuse one who does not see every project what only a person who does so does, in these words.
 *
 * @throws OutOfReachError when they do not see every one there is and will be.
 */
export function refuseUnlessAllSeen(rights: Rights, does: string): void {
  if (!rights.sees(null)) throw new OutOfReachError(does);
}

/** A change of the lists every project's tasks stand in by one who does not see all that stands in them. */
export class ElsewhereError extends OutOfReachError {
  /** What the page knows the refusal by. */
  readonly kind: 'elsewhere';

  /** The refusal: whose the change is to make, never what stands behind an entry. */
  constructor() {
    super("changes the workspace's settings");
    this.kind = 'elsewhere';
  }
}

/**
 * Refuse one who does not see every task there is a change of the statuses and types, before any task is read.
 *
 * @security the lists every project's tasks stand in - changed only by one who sees every project and its tasks whole,
 *   so that no refusal of theirs tells of a task they do not see
 *
 * @throws ElsewhereError.
 */
export function refuseUnlessWhole(rights: Rights): void {
  if (!rights.sees(null) || !isWorkOpen(rights, null)) throw new ElsewhereError();
}

/**
 * Refuse one who does not see every task and every issue there is a change of the priorities, which both have.
 *
 * @throws ElsewhereError.
 */
export function refuseUnlessRanked(rights: Rights): void {
  refuseUnlessWhole(rights);
  if (!rights.may('risks', 'see', null)) throw new ElsewhereError();
}
