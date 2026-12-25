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

/** A release and the page of its notes; on the Edge channel, an edge build (`edge-<short commit>`) and its commit. */
export interface Release {
  readonly version: string;
  readonly notesUrl?: string | null;
  /** It needs a person's steps, so it never installs by itself at night. */
  readonly manual?: boolean;
}

/** An update the copy started by itself at night: the version, and the minute it started in the team's time zone. */
export interface NightRun {
  readonly version: string;
  /** `2026-12-17T03:10`. */
  readonly at: string;
}

/**
 * The night updates of a copy with the button.
 *
 * @remarks
 * `on`: whether they are on in the whole copy, absent when that could not be read. `locked`: the copy's own settings
 * (`VIKHA_AUTO_UPDATE`) decide them, and the switch is shown disabled; otherwise they are as a person last turned them,
 * from any workspace, on before anyone did. `last`: the night update that brought the running version.
 * `missed`: a release that may go in at night was out over a whole night (02:00 to 05:00 in the team's time zone)
 * and the copy still runs an older version, so the machine was off or asleep then; null when none was missed.
 */
export interface NightShown {
  readonly locked?: boolean;
  readonly on?: boolean;
  readonly last?: NightRun | null;
  readonly missed?: string | null;
}

/**
 * The channel a copy with the button updates on (#374): Stable, the released versions; Edge, every build of the main
 * line.
 *
 * @remarks
 * `locked`: the copy's own settings (`VIKHA_CHANNEL`) decide it, and the switch is shown disabled; otherwise `by`
 * names who chose it and `at` when (ISO 8601), both null before anyone chose.
 */
export interface ChannelShown {
  readonly value: 'stable' | 'edge';
  readonly locked: boolean;
  readonly by: string | null;
  readonly at: string | null;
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
  /** Night updates; absent for a copy updated by command. */
  readonly night?: NightShown | null;
  /** The update channel; absent for a copy updated by command. */
  readonly channel?: ChannelShown | null;
}

/** The server's answer: what Settings shows, and what could not be read, in words (null when everything was). */
export interface ServerUpdates extends VersionShown {
  readonly problem: string | null;
}
