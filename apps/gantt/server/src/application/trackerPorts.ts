// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What the check of a tracker's connection, and picking a project of the tracker's, need from outside. */
import type { TrackerSeen } from '@vikha/domain';
import type { TrackerProjectFound } from '../domain/pickedProjects.ts';
import type { TrackerSignIn } from '../domain/trackerCheck.ts';

/** Whose account it is, and the projects it may see. */
export interface TrackerListing {
  readonly who: string;
  readonly projects: readonly TrackerProjectFound[];
}

/** The accounts of a tracker, each reached with its own token. */
export interface TrackerAccounts {
  /**
   * Whose account it is and the projects it may see, by name, asked once.
   *
   * @throws RefusedError in Vikha's own words when the tracker does not say, whatever the reason; its `cause` the
   * tracker's error.
   */
  seenBy(signIn: TrackerSignIn): Promise<TrackerSeen>;
  /**
   * The same, each project with the id Vikha keeps for it as a source.
   *
   * @throws as {@link TrackerAccounts.seenBy}.
   */
  listed(signIn: TrackerSignIn): Promise<TrackerListing>;
  /**
   * The project with this key as the account sees it at this moment; null when it sees none.
   *
   * @throws as {@link TrackerAccounts.seenBy}.
   */
  found(signIn: TrackerSignIn, key: string): Promise<TrackerProjectFound | null>;
}
