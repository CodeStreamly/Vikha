// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The two clients a copy keeps of its own: the one in use, which signs its people in, and the one on trial, which signs
 * nobody in until a sign-in with it passes; `ports.ts` hands their stores on.
 *
 * @security the client's secret - kept sealed only, opened at each call, so a client written out or logged holds none
 */
import type { FailedTrial, SignInAudience, TrialFailure } from '@vikha/domain';
import type { KeptClient, SignedIn, SignInAnswer, SignInAsked, SignInProof } from './signInPorts.ts';

/** Who saved a client, by the name they are shown by, and when, ISO 8601 in UTC. */
export interface ClientSet {
  readonly by: string;
  readonly at: string;
}

/** Who passed the trial of a client, as their account names them, and when, ISO 8601 in UTC. */
interface ClientTested {
  readonly name: string;
  readonly email: string;
  readonly at: string;
}

/** The client in use as it is kept, with who set it and who passed its trial (null: nobody did). */
export interface ClientInUse extends KeptClient {
  readonly set: ClientSet;
  readonly tested: ClientTested | null;
}

/** The account that passed a trial: whose it is, and the company it is of (null: of none). */
export type PassingAccount = Pick<SignedIn, 'name' | 'email' | 'domain'>;

/** Where the copy keeps the client in use: one, or none while sign-in with it is off. */
export interface CopyClients {
  /** The client kept; null when none is. */
  kept(): Promise<ClientInUse | null>;
  /**
   * Take the client of this trial, passed by this account, into use in place of the one kept, and keep none on trial;
   * null, and nothing changed, when that trial is no longer the one kept.
   *
   * @remarks
   * A client for a company's accounts is closed to the company of the account that passed. Every session the client
   * before it gave ends, unless it is the same client with another secret or audience.
   *
   * @throws RangeError when only a company's accounts may sign in and the account is of none.
   */
  keep(attempt: string, by: PassingAccount): Promise<ClientInUse | null>;
  /** Keep none, on trial neither: every session the client gave ends; whose each address is stays known. */
  remove(): Promise<void>;
}

/** A client to put on trial, its secret as it was typed. */
export interface ClientToTry {
  readonly id: string;
  readonly audience: SignInAudience;
  readonly secret: string;
}

/** The client on trial as kept: its secret null when the copy's key no longer opens its seal, which is reported. */
export interface KeptTrial extends Omit<ClientToTry, 'secret'> {
  /** This save's own id, another one at every save, the same client's too. */
  readonly attempt: string;
  readonly set: ClientSet;
  /** How its last trial failed, and when; null when none did. */
  readonly failure: FailedTrial | null;
  /** The client's secret, opened at each call; null when it cannot be. */
  secret(): string | null;
}

/** Where the copy keeps the client on trial: one, or none. */
export interface SignInTrials {
  /** The client on trial; null when none is. */
  kept(): Promise<KeptTrial | null>;
  /** Put this client on trial in place of any before it, saying who set it, and give it as kept. */
  keep(client: ClientToTry, by: string): Promise<KeptTrial>;
  /**
   * Put the client in use with this id on trial as it is kept, beside itself, and give it; null, and nothing changed,
   * when it is in use no more or a client is on trial already.
   */
  again(id: string): Promise<KeptTrial | null>;
  /** Keep how this trial failed; nothing when it is no longer the one kept. */
  fail(attempt: string, failure: TrialFailure): Promise<void>;
  /** Keep none on trial; the client in use stays. */
  drop(): Promise<void>;
}

/** The account that came back from a trial, and why its address proves nobody; null when the provider vouches for it. */
export interface CameBack {
  readonly account: PassingAccount;
  readonly unvouched: string | null;
}

/** An answer that is not proven to be to the sign-in it came for: a check of what the provider signed failed. */
export class UnprovenAnswerError extends Error {}

/** The provider asked with the client on trial. */
export interface TrialProvider {
  /**
   * What the provider says when it refuses the client's id or secret, asked with a made-up code; null when it knows
   * them.
   *
   * @throws Error when the provider could not be asked.
   */
  refusedClient(): Promise<string | null>;
  /** Where the browser goes to sign in with the client, the answer coming to the address registered with it. */
  startUrl(asked: SignInAsked): string;
  /**
   * The account that came back with this code; how the trial failed when the provider refuses the client or the code.
   *
   * @throws UnprovenAnswerError when what it signed is not proven to be to this sign-in; Error when the provider could
   * not be asked.
   */
  came(answer: Omit<SignInAnswer, 'back'>, proof: SignInProof): Promise<CameBack | TrialFailure>;
}
