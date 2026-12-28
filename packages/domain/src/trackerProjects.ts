// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The tracker's projects a workspace reads: every one its account may see, or those chosen; and the same choice as one
 * text, which is how the copy's environment sets it and how two choices are compared.
 */

/**
 * The tracker's projects a workspace reads: `all` that its account may see, those that come later too, or the ones
 * chosen, by the tracker's keys; an empty list is none chosen yet.
 */
export type TrackerProjects = 'all' | readonly string[];

/** What stands for every project in a text: no key is written so. */
const EVERY = '*';

/** The choice as a text, the same for the same projects whatever their order: their keys between commas. */
export function projectsText(projects: TrackerProjects): string {
  return projects === 'all' ? EVERY : [...new Set(projects)].sort().join(',');
}

/** The choice a text makes: its keys in their order, each once, in capitals as a tracker has them, no spaces around. */
export function projectsIn(text: string): TrackerProjects {
  if (text === EVERY) return 'all';
  const keys = text.split(',').map((key) => key.trim().toUpperCase());
  return [...new Set(keys)].filter((key) => key !== '');
}

/**
 * The one project given to a reader that knows only one: the first chosen; empty when none is, and for every project.
 *
 * @remarks
 * The settings are kept, answered and exported with it as `project`, beside `projects`, for the release before
 * `projects` came and for a page still open from it. It goes no sooner than two weeks after the release that brings
 * `projects`.
 */
export function oneProject(projects: TrackerProjects): string {
  return projects === 'all' ? '' : (projects[0] ?? '');
}

/** The account a check of the tracker's connection asks about, with the token typed for it; null for the one kept. */
export interface TrackerAsked {
  readonly site: string;
  readonly email: string;
  readonly token: string | null;
}

/** A project of the tracker as one to be made of it is picked: whether it is taken, and by which of Vikha's. */
export interface TrackerProjectListed {
  readonly key: string;
  readonly name: string;
  /** Whether a project of Vikha is made of it already, or the workspace reads it. */
  readonly taken: boolean;
  /** The name of the project that has it; absent when none has, and when the reader does not see that one. */
  readonly project?: string;
}

/** The projects the tracker connected shows the workspace's account, and whose account it is. */
export interface TrackerListed {
  readonly account: string;
  readonly projects: readonly TrackerProjectListed[];
}

/** What a tracker says of an account: whose it is, and the projects it may see, by name. */
export interface TrackerSeen {
  readonly who: string;
  readonly projects: readonly { readonly key: string; readonly name: string }[];
}
