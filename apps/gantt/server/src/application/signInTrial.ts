// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The trial of the client a copy is to sign its people in with (#237): a real sign-in at the provider that begins no
 * session.
 *
 * @remarks
 * Passed, the client is the one in use; failed, it stays on trial with why, and the one in use as it was. While none is
 * on trial the client in use is tried again: it is put on trial beside itself only once its answer has come, so a trial
 * left at the provider leaves the sign-in as it stood. Beside itself after a failure it is that same client still, so of
 * several browsers that try it at once each one's answer counts.
 *
 * A trial is of the client its person saw: when another is kept by then, none begins.
 *
 * @security the client in use - changed only by an answer proven to be to a trial this browser began, of the very save
 * that is on trial, or in use with no other on trial, still; whoever finishes it is checked where the answer comes (`interface/signInTrial.ts`)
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
  type ClientInUse,
  type ClientSet,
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

/** The client a person saw as they asked to try it: its id, and when it was set; undefined where they did not say. */
interface SeenClient {
  readonly id: string | undefined;
  readonly setAt: string | undefined;
}

/** Why no trial began: no client is kept, or its secret does not open; or it is another one than the one seen. */
export type NotBegun = 'none' | 'another';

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

/** A trial that passed: the account, and what its pass changed of the client in use. */
export interface TrialPass {
  readonly account: PassingAccount;
  /** The client in use by it now. */
  readonly client: ClientInUse;
  /** Whether a client is in use now that was not, another save of the same one too. */
  readonly isAnother: boolean;
  /** The company whose accounts it lets in in place of the one before's; null when no company took another's place. */
  readonly movedTo: string | null;
}

/** What the provider answers when the person cancelled there (RFC 6749 §4.1.2.1). */
const CANCELLED = 'access_denied';

/** Told where only a company's accounts may sign in; whose account it was is not said, for every workspace reads it. */
const OF_NO_COMPANY = "The account is of no company; sign in with a company's account, or let any account in";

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
    return { kind: 'otherCompany', reason: OF_NO_COMPANY };
  }
  if (unvouched !== null) return { kind: 'unaccepted', reason: unvouched };
  const isAnother = as !== null && as.toLowerCase() !== account.email.toLowerCase();
  return isAnother ? { kind: 'otherAccount', reason: OTHER_ACCOUNT } : account;
}

/** A client as it was saved: its id, and by whom and when it was set. */
interface Saved {
  readonly id: string;
  readonly set: ClientSet;
}

/** The client in use as a trial of its own, not kept anywhere: its attempt names this very save of it. */
function tryAgain(client: ClientInUse): KeptTrial {
  const { id, audience, set } = client;
  const attempt = `in use since ${set.at}: ${id}`;
  return { attempt, id, audience: audience.kind, set, failure: null, secret: () => client.secret() };
}

/** Whether the two are one save of one client. */
function isSameSave(one: Saved, other: Saved): boolean {
  return one.id === other.id && one.set.at === other.set.at;
}

/** The company whose accounts alone the client lets in; null for anyone's, or without a client. */
function companyOf(client: ClientInUse | null): string | null {
  return client?.audience.kind === 'company' ? client.audience.domain : null;
}

/** What this account's pass changed of the client in use, from the one before (null: none) to the one now. */
function passOf(account: PassingAccount, before: ClientInUse | null, now: ClientInUse): TrialPass {
  const [from, to] = [companyOf(before), companyOf(now)];
  const isAnother = before === null || !isSameSave(before, now);
  return { account, client: now, isAnother, movedTo: from === null || from === to ? null : to };
}

/** Trying the client on trial, or the one in use while none is, with a sign-in. */
export class SignInTrial {
  readonly #parts: TrialParts;

  /** Over these parts. */
  constructor(parts: TrialParts) {
    this.#parts = parts;
  }

  /** Begin the trial of the client seen at the address `back`, where its answer ends up; else why none began. */
  async begin(back: string, seen: SeenClient): Promise<(BegunTrial & { readonly url: string }) | NotBegun> {
    const { secrets, returns, providerOf } = this.#parts;
    const trial = await this.#toTry();
    if (trial === null) return 'none';
    if (trial.id !== seen.id || trial.set.at !== seen.setAt) return 'another';
    if (trial.secret() === null) return 'none';
    const { proof, asked } = proving(secrets, (secret) => returns.state(secret, back));
    return { url: providerOf(trial).startUrl(asked), attempt: trial.attempt, proof };
  }

  /** The address the trial or sign-in with this state began at, where its answer belongs; null when it is none's. */
  belongsAt(state: string | undefined): string | null {
    return state === undefined ? null : this.#parts.returns.backOf(state);
  }

  /**
   * Finish the trial by its answer, for a person signed in with the account at this address (null: entered by a name):
   * the pass, its client the one in use from now on; null when none did, why kept on the trial.
   *
   * @remarks
   * Nothing is kept of an answer that is not to this trial or comes later than one waits, nor of one that comes once
   * its client was saved again or dropped.
   */
  async finish(begun: BegunTrial, came: TrialAnswer, as: string | null): Promise<TrialPass | null> {
    const trial = await this.#answered(begun, came.state);
    const back = trial === null ? null : await this.#backFrom(trial, came, begun.proof);
    if (trial === null || back === null) return null;
    return this.#ended(trial, 'kind' in back ? back : judged(trial, back, as));
  }

  /** The trial ended so: the pass when its client is in use by it now; null when not, why kept on the trial. */
  async #ended(trial: KeptTrial, outcome: PassingAccount | TrialFailure): Promise<TrialPass | null> {
    const { own, trials } = this.#parts;
    const onTrial = await trials.kept();
    const kept = onTrial?.attempt === trial.attempt ? onTrial : await this.#besideItself(trial, onTrial);
    if (kept === null) return null;
    if ('kind' in outcome) {
      await trials.fail(kept.attempt, outcome);
      return null;
    }
    const before = own.inUse();
    const now = await own.keep(kept.attempt, outcome);
    return now === null ? null : passOf(outcome, before, now);
  }

  /** The client this trial is of on trial beside itself, put there unless it is; null when it is not the very one in use, or another is on trial. */
  async #besideItself({ attempt }: KeptTrial, onTrial: KeptTrial | null): Promise<KeptTrial | null> {
    const inUse = this.#parts.own.inUse();
    if (inUse === null || tryAgain(inUse).attempt !== attempt) return null;
    if (onTrial === null) return this.#parts.trials.again(inUse.id);
    return isSameSave(onTrial, inUse) ? onTrial : null;
  }

  /** The client a trial is of now: the one on trial, else the one in use, on trial beside itself too; null when none is kept. */
  async #toTry(): Promise<KeptTrial | null> {
    const [inUse, onTrial] = [this.#parts.own.inUse(), await this.#parts.trials.kept()];
    if (inUse === null) return onTrial;
    return onTrial === null || isSameSave(onTrial, inUse) ? tryAgain(inUse) : onTrial;
  }

  /** The client to try while it is the one begun with, and the state is this trial's and not too old; null else. */
  async #answered({ attempt, proof }: BegunTrial, state: string | undefined): Promise<KeptTrial | null> {
    const trial = await this.#toTry();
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
