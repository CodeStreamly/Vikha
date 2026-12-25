// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What the page needs from outside to test a tracker's connection before it is saved; `ports.ts` hands it on. */
import type { TrackerAsked, TrackerSeen } from '@vikha/domain';

/** The tracker's accounts, as the server reaches them. */
export interface TrackerAccounts {
  /**
   * Whose account it is and the projects it may see.
   *
   * @remarks
   * Rejects with a `RequestRefusedError` carrying the server's reason when the tracker does not let it in or the
   * person may not ask, else with an Error.
   */
  seenBy(asked: TrackerAsked): Promise<TrackerSeen>;
}
