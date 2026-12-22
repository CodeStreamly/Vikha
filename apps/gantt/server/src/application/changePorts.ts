// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Hearing that something changed, from outside; `ports.ts` hands it on. */

/** The word that something a page shows changed in a workspace, whichever server or command changed it. */
export interface ChangeFeed {
  /** Aborted once the server is closing: whoever follows the changes stops. */
  readonly closing: AbortSignal;
  /**
   * Call `heard` each time something may have changed in the workspace with this id, until the function given back is
   * called.
   *
   * @remarks
   * It says nothing of what changed. After the feed itself was lost for a while everyone is called once, since what
   * changed meanwhile was not heard.
   */
  hear(workspace: string, heard: () => void): () => void;
}
