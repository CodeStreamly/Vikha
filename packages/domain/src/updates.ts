// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A copy's version and its updates as the server answers them (`GET /api/updates`) and Settings shows them.
 *
 * @remarks
 * The shape is the design system's `VikhaVersion & VikhaUpdateInfo`, plus `problem`: what could not be read, in
 * words, which the page reports and does not show.
 */

/** A step of a running update: the image downloaded, the data dumped, the app restarted on the new image. */
export type UpdateStep = 'download' | 'backup' | 'restart';

/** An update as Settings shows it: the step while it runs, then how it ended; null when none ran. */
export type UpdateShown =
  | { readonly step: UpdateStep; readonly version: string }
  | { readonly outcome: 'done'; readonly from: string }
  | { readonly outcome: 'rolledBack'; readonly version: string }
  | null;

/** A release and the page of its notes. */
export interface Release {
  readonly version: string;
  readonly notesUrl?: string | null;
}

/** What Settings shows: the running version and, for a copy a team runs itself, how it updates. */
export interface VersionShown {
  readonly current: string;
  readonly build: string;
  readonly builtAt: string;
  readonly notesUrl?: string | null;
  readonly by?: 'button' | 'command';
  /** The newest release, only when it is newer than the running one. */
  readonly latest?: Release | null;
  readonly guideUrl?: string | null;
  readonly update?: UpdateShown;
}

/** The server's answer: what Settings shows, and what could not be read, in words (null when everything was). */
export interface ServerUpdates extends VersionShown {
  readonly problem: string | null;
}
