// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The trial of the client a copy is to sign its people in with (#237): a real sign-in at the provider that begins no
 * session.
 *
 * @remarks
 * Passed, the client is the one in use; failed, it stays on trial with why, and the one in use as it was.
 *
 * @security the client in use - changed only by an answer proven to be to a trial this browser began, of the very save
 * that is on trial still; whoever finishes it is checked where the answer comes (`interface/signInTrial.ts`)
 */
import type { TrialFailure } from '@vikha/domain';
import type { OwnSignIn } from './ownSignIn.ts';
import type { ErrorReporter, Secrets, SignInTrials } from './ports.ts';
import type { SignInProof } from './signInPorts.ts';
import { proving } from './signInProof.ts';
import type { SignInReturns } from './signInReturns.ts';
import {
  UnprovenAnswerError,
  type CameBack,
  type KeptTrial,
  type PassingAccount,
  type TrialProvider,
} from './signInTrialPorts.ts';

/** What a trial runs over: the clients, the provider asked, the copy's address and secrets, where errors go. */
export interface TrialParts {
  readonly own: OwnSignIn;
  readonly trials: SignInTrials;
  readonly providerOf: (trial: KeptTrial) => TrialProvider;
  readonly returns: SignInReturns;
  readonly secrets: Secrets;
  readonly reporter: ErrorReporter;
}

/** A trial begun: the save it is of, and what its answer is proven by. */
interface BegunTrial {
  readonly attempt: string;
  readonly proof: SignInProof;
}

/** What the browser brought back from the provider: its state, and the code or why there is none. */
export interface TrialAnswer {
  readonly state: string | undefined;
  readonly code?: string | undefined;
  readonly error?: string | undefined;
  readonly description?: string | undefined;
}

/** What the provider answers when the person cancelled there (RFC 6749 §4.1.2.1). */
const CANCELLED = 'access_denied';

/** Told to a person signed in to the copy who came back with another account. */
const OTHER_ACCOUNT = 'Sign in with the account you are signed in to Vikha with';

/** A trial that failed for none of the reasons told apart, with the provider's sentence when it gave one. */
function failed(reason = ''): TrialFailure {
  return { kind: 'failed', reason };
}

/**
 * The account when it passes the trial, run by a person signed in with the account at this address (null: entered by a
 * name); else why it does not.
 */
function judged(
  { audience }: KeptTrial,
  { account, unvouched }: CameBack,
  as: string | null,
): PassingAccount | TrialFailure {
  if (audience === 'company' && account.domain === null) {
    const reason = `${account.email} is of no company; sign in with a company's account, or let any account in`;
    return { kind: 'otherCompany', reason };
  }
  if (unvouched !== null) return { kind: 'unaccepted', reason: unvouched };
  const isAnother = as !== null && as.toLowerCase() !== account.email.toLowerCase();
  return isAnother ? { kind: 'otherAccount', reason: OTHER_ACCOUNT } : account;
}

/** Trying the client on trial with a sign-in. */
export class SignInTrial {
  readonly #parts: TrialParts;

  /** Over these parts. */
  constructor(parts: TrialParts) {
    this.#parts = parts;
  }

  /** Begin the trial at the address `back`, where its answer ends up; null when no client whose secret opens is on trial. */
  async begin(back: string): Promise<(BegunTrial & { readonly url: string }) | null> {
    const { trials, secrets, returns, providerOf } = this.#parts;
    const trial = await trials.kept();
    if (trial === null || trial.secret() === null) return null;
    const { proof, asked } = proving(secrets, (secret) => returns.state(secret, back));
    return { url: providerOf(trial).startUrl(asked), attempt: trial.attempt, proof };
  }

  /** The address the trial or sign-in with this state began at, where its answer belongs; null when it is none's. */
  belongsAt(state: string | undefined): string | null {
    return state === undefined ? null : this.#parts.returns.backOf(state);
  }

  /**
   * Finish the trial by its answer, for a person signed in with the account at this address (null: entered by a name):
   * the account that passed, its client the one in use from now on; null when none did, why kept on the trial.
   *
   * @remarks
   * Nothing is kept of an answer that is not to this trial or comes later than one waits, nor of one that comes once
   * its client was saved again or dropped.
   */
  async finish(begun: BegunTrial, came: TrialAnswer, as: string | null): Promise<PassingAccount | null> {
    const { own, trials } = this.#parts;
    const trial = await this.#answered(begun, came.state);
    const back = trial === null ? null : await this.#backFrom(trial, came, begun.proof);
    if (trial === null || back === null) return null;
    const outcome = 'kind' in back ? back : judged(trial, back, as);
    if ('kind' in outcome) {
      await trials.fail(trial.attempt, outcome);
      return null;
    }
    return (await own.keep(trial.attempt, outcome)) ? outcome : null;
  }

  /** The client on trial while it is the one begun with, and the state is this trial's and not too old; null else. */
  async #answered({ attempt, proof }: BegunTrial, state: string | undefined): Promise<KeptTrial | null> {
    const trial = await this.#parts.trials.kept();
    const isToIt = state === proof.state && this.belongsAt(state) !== null;
    return isToIt && trial?.attempt === attempt ? trial : null;
  }

  /** Who came back from the provider, or how the trial failed there; null when the answer is not proven to be to it. */
  async #backFrom(trial: KeptTrial, came: TrialAnswer, proof: SignInProof): Promise<CameBack | TrialFailure | null> {
    const { code, error, description } = came;
    if (error === CANCELLED) return { kind: 'cancelled', reason: '' };
    if (error !== undefined || code === undefined) return failed(description ?? error);
    try {
      return await this.#parts.providerOf(trial).came({ code, state: proof.state }, proof);
    } catch (thrown: unknown) {
      this.#parts.reporter.report(thrown, { source: 'sign-in trial' });
      return thrown instanceof UnprovenAnswerError ? null : failed();
    }
  }
}
