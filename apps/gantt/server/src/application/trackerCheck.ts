// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The check of a tracker's connection before it is saved: whose account it is and which projects it may see.
 *
 * @remarks
 * A person chooses among those projects. Nothing is kept.
 *
 * @security a tracker's account and its projects - checked only by one who sees every project, and with the token kept
 *   only at the address and for the account it was typed for
 */
import type { Access, TrackerAsked, TrackerSeen } from '@vikha/domain';
import { RefusedError } from '../domain/recording.ts';
import { signInAsked } from '../domain/trackerCheck.ts';
import { refuseUnlessAllSeen } from '../domain/wholeWorkspace.ts';
import type { TrackerAccounts } from './trackerPorts.ts';
import type { CopyWorkspace } from './workspace.ts';

/** The check, over the workspace a copy holds at each call. */
export class TrackerCheck {
  readonly #copy: Pick<CopyWorkspace, 'held' | 'parts'>;
  readonly #accounts: TrackerAccounts;

  /** Over this workspace of the copy, asking these accounts. */
  constructor(copy: Pick<CopyWorkspace, 'held' | 'parts'>, accounts: TrackerAccounts) {
    this.#copy = copy;
    this.#accounts = accounts;
  }

  /**
   * What the tracker says of the account asked about, to one who sees these projects.
   *
   * @throws OutOfReachError when they do not see every project; RefusedError when no workspace is held, and as
   * {@link signInAsked} and {@link TrackerAccounts.seenBy} do.
   */
  async check(projects: Access['projects'], asked: TrackerAsked): Promise<TrackerSeen> {
    refuseUnlessAllSeen(projects, "checks the tracker's connection");
    const held = this.#copy.held();
    if (held === null) throw new RefusedError('This copy holds no workspace');
    return this.#accounts.seenBy(signInAsked(held, asked, this.#copy.parts().fixed));
  }
}
