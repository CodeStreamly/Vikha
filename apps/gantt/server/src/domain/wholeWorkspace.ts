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

/**
 * Refuse one who does not see every project what only a person who does so does, in these words.
 *
 * @throws OutOfReachError when they do not see every one there is and will be.
 */
export function refuseUnlessAllSeen(rights: Rights, does: string): void {
  if (!rights.sees(null)) throw new OutOfReachError(does);
}
