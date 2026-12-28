// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Checking a tracker's connection before it is saved: the account asked about held to what a save of it would be, and
 * Vikha's own words for a tracker that does not answer as one.
 *
 * @security the token kept - it goes only where a save would send it: never to another address or for another account
 */
import type { PullFailure, TrackerAsked } from '@vikha/domain';
import { RefusedError } from './recording.ts';
import { settingsRunning, type Fixed } from './settingsRunning.ts';
import { refuseTouched } from './workspaceChange.ts';
import type { Workspace } from './workspace.ts';

/** An account to sign in to the tracker as. */
export interface TrackerSignIn extends TrackerAsked {
  readonly token: string;
}

/**
 * The account to sign in as: the one asked about, with the token typed for it, else the one the workspace runs on.
 *
 * @throws RefusedError as a save of it would be, and when the address, the account or the token is missing.
 */
export function signInAsked(held: Workspace, asked: TrackerAsked, fixed: Fixed): TrackerSignIn {
  const { site, email, token: typed } = asked;
  const running = settingsRunning(held, fixed);
  const unsaid = { address: null, teamCalendar: null, automations: [] };
  const tracker = { ...running.tracker, site, email };
  refuseTouched(held, { ...running, ...unsaid, tracker, token: typed }, fixed);
  const token = typed ?? fixed.token ?? held.secrets.trackerToken;
  if ([site, email, token].includes('')) {
    throw new RefusedError("The tracker's address, account and token are all needed to check it");
  }
  return { site, email, token };
}

/**
 * The account the workspace runs on, its projects chosen or not; null when the address, the account or the token is
 * missing.
 *
 * @remarks
 * The address has no slash at its end, as the one its tasks are read from.
 */
export function signInRunning(held: Workspace, fixed: Fixed): TrackerSignIn | null {
  const { site, email } = settingsRunning(held, fixed).tracker;
  const token = fixed.token ?? held.secrets.trackerToken;
  return [site, email, token].includes('') ? null : { site: site.replace(/\/+$/u, ''), email, token };
}

/** Why a check failed: it reads no tasks, so never a part of them. */
type CheckFailure = Exclude<PullFailure, 'part'>;

/** The words of each kind of failure to one who has just typed the address, the account and the token. */
const WORDS: Readonly<Record<CheckFailure, string>> = {
  signIn: 'The tracker does not know this account or its token',
  access: 'The tracker does not let this account in',
  missing: 'No tracker was found at this address',
  busy: 'The tracker asks to wait: too many requests. Try again in a minute',
  silent: 'The tracker did not answer. Try again',
  unreadable: 'What answers at this address is not a tracker Vikha can read',
  other: 'The tracker could not be checked',
};

/** Why the tracker could not be checked, in plain words. */
export function checkFailureWords(failure: CheckFailure): string {
  return WORDS[failure];
}
