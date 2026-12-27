// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The sign-in client a copy keeps of its own, as the server answers it (`GET /api/copy/sign-in`) and Settings shows it
 * (#237).
 *
 * @remarks
 * Two clients at most: the one in use, which signs people in, and the one on trial, which signs nobody in until a
 * sign-in with it passes. A client's secret is in no answer; its id is not secret.
 */

/** Who may sign in with the client: the accounts of the company whose account passed the trial, or any account. */
export type SignInAudience = 'company' | 'anyone';

/**
 * How the client shown stands: the one on trial while there is one, else the one in use.
 *
 * @remarks
 * On trial: `saved`, kept and not tried, or its trial not answered; `failed`, its last trial failed, or the copy's key
 * does not open its secret while the one in use signs people in. In use: `on` when `tested` names who passed its trial,
 * else `saved`. `unreadable`: the copy's key no longer opens the secret of the client shown, so it cannot
 * be tried, and nobody new gets in, until the secret is entered again.
 */
export type CopySignInState = 'none' | 'saved' | 'on' | 'failed' | 'unreadable';

/** Every kind a trial's failure can be of. */
export const TRIAL_FAILURES = [
  'cancelled',
  'wrongSecret',
  'otherCompany',
  'unaccepted',
  'otherAccount',
  'secretClosed',
  'failed',
] as const;

/**
 * Why a trial failed: the person cancelled it at the provider; the provider refused the client's id or secret; only a
 * company's accounts may sign in and the account is of none; the provider does not vouch for the account's address;
 * the person is signed in with another account; the copy's key does not open the client's secret, so it cannot be tried
 * until the secret is entered again; or anything else.
 */
export type TrialFailureKind = (typeof TRIAL_FAILURES)[number];

/** How the last trial of a client failed. */
export interface TrialFailure {
  readonly kind: TrialFailureKind;
  /** The provider's own sentence, or the copy's, in English; empty when there is none. */
  readonly reason: string;
}

/** How the last trial of the client shown failed, and when, ISO 8601 with its zone. */
export interface FailedTrial extends TrialFailure {
  readonly at: string;
}

/** Who passed the trial of the client in use. */
export interface PassedTrial {
  readonly name: string;
  readonly email: string;
  /** The company sign-in is closed to; null when anyone may sign in. */
  readonly domain: string | null;
  /** When, ISO 8601 with its zone. */
  readonly at: string;
}

/** The client that signs people in, beside whichever is shown. */
export interface ClientSigningIn {
  readonly clientId: string;
  readonly audience: SignInAudience;
  /** Whether the client on trial is this very one as it is kept, tried again: nothing is replaced when it passes. */
  readonly isOnTrial: boolean;
  /** Whether the copy's key no longer opens its secret: whoever is in stays in, and nobody new gets in with it. */
  readonly isUnreadable: boolean;
}

/** The `reason` beside a refused save (400) that brings no secret where none that opens is kept for its client. */
export const NO_SECRET_KEPT = 'no-secret';

/** The copy's own sign-in as Settings shows it to who may set it up. */
export interface CopySignIn {
  readonly state: CopySignInState;
  /** The id of the client shown; null for `none`, as each field of that client is. */
  readonly clientId: string | null;
  readonly audience: SignInAudience | null;
  /** The one address the copy registers with the provider, whichever client it keeps. */
  readonly redirect: string;
  /** The name of who saved the client shown, their address when they have none; null when it is not told to who asks. */
  readonly setBy: string | null;
  /** When they did, ISO 8601 with its zone. */
  readonly setAt: string | null;
  /**
   * Who passed the trial of the client in use, beside another on trial too; null while none is, nobody tried it, or
   * whoever did is not told to who asks: on a copy on its own machine only the owner of the workspace open is.
   */
  readonly tested: PassedTrial | null;
  /** Why the last trial of the client shown failed, and when; null unless it did. */
  readonly failure: FailedTrial | null;
  /** The client that signs people in now; null while none does. */
  readonly inUse: ClientSigningIn | null;
  /** Whether the account that passes the trial becomes the account of the owner of the workspace open. */
  readonly willLinkOwner: boolean;
  /** The other ways into the copy: by a name, on its own machine only; through a company's own sign-in. */
  readonly otherWays: { readonly byName: boolean; readonly company: boolean };
}

/** The client as the owner sends it (`PUT /api/copy/sign-in`): its secret null to keep the one kept for this id. */
export interface CopySignInSave {
  readonly clientId: string;
  readonly secret: string | null;
  readonly audience: SignInAudience;
}
