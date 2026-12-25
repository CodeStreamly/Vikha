// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What the check of a tracker's connection needs from outside. */
import type { TrackerSeen } from '@vikha/domain';
import type { TrackerSignIn } from '../domain/trackerCheck.ts';

/** The accounts of a tracker, each reached with its own token. */
export interface TrackerAccounts {
  /**
   * Whose account it is and the projects it may see, by name, asked once.
   *
   * @throws RefusedError in Vikha's own words when the tracker does not say, whatever the reason; its `cause` the
   * tracker's error.
   */
  seenBy(signIn: TrackerSignIn): Promise<TrackerSeen>;
}
