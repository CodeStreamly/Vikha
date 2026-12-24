// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Setting up the copy's own sign-in (#237): a client saved on trial, the one in use changed by nothing but a trial that
 * passed or its removal, and both read as Settings shows them.
 *
 * @security the client's secret - kept as it comes, sealed by the store, and in nothing that is read back
 */
import type { CopySignIn, CopySignInSave } from '@vikha/domain';
import type { OwnSignIn } from './ownSignIn.ts';
import type { ErrorReporter, SignInTrials } from './ports.ts';
import type { SignInReturns } from './signInReturns.ts';
import type { ClientInUse, ClientSet, KeptTrial, TrialProvider } from './signInTrialPorts.ts';

/** What the sign-in is set up over: the client in use, the one on trial, the provider asked, the copy's address. */
interface SetupParts {
  readonly own: OwnSignIn;
  readonly trials: SignInTrials;
  readonly providerOf: (trial: KeptTrial) => TrialProvider;
  readonly returns: Pick<SignInReturns, 'registered'>;
  readonly reporter: ErrorReporter;
}

/** How the one who sets it up reached the copy: on its own machine or on a server, by a name or with an account. */
interface SetupAsker {
  readonly isOnOwnMachine: boolean;
  readonly isByName: boolean;
}

/** The fields of the client shown. */
type Shown = Pick<CopySignIn, 'state' | 'clientId' | 'audience' | 'setBy' | 'setAt' | 'failure'>;

/** The fields of a copy that keeps no client. */
const NONE: Shown = { state: 'none', clientId: null, audience: null, setBy: null, setAt: null, failure: null };

/** Who saved a client and when, as they are read. */
function setOf({ by, at }: ClientSet): Pick<CopySignIn, 'setBy' | 'setAt'> {
  return { setBy: by, setAt: at };
}

/** The client on trial, as it is shown. */
function trialShown({ id, audience, failure, set }: KeptTrial): Shown {
  return { state: failure === null ? 'saved' : 'failed', clientId: id, audience, failure, ...setOf(set) };
}

/** The client in use, as it is shown while none is on trial. */
function inUseShown(client: ClientInUse): Shown {
  const state = client.secret() === null ? 'unreadable' : 'on';
  return { state, clientId: client.id, audience: client.audience.kind, failure: null, ...setOf(client.set) };
}

/** What is read of the client in use beside whichever is shown: who passed its trial, its id and whom it lets in. */
function used(client: ClientInUse | null): Pick<CopySignIn, 'tested' | 'inUse'> {
  if (client === null) return { tested: null, inUse: null };
  const { id, audience, tested } = client;
  const domain = audience.kind === 'company' ? audience.domain : null;
  return { tested: tested === null ? null : { ...tested, domain }, inUse: { clientId: id, audience: audience.kind } };
}

/** The copy's own sign-in, set up by who may (`interface/signInSetup.ts`). */
export class SignInSetup {
  readonly #parts: SetupParts;

  /** Over these parts. */
  constructor(parts: SetupParts) {
    this.#parts = parts;
  }

  /** How the copy's own sign-in stands, as Settings shows it to this asker. */
  async view({ isOnOwnMachine, isByName }: SetupAsker): Promise<CopySignIn> {
    const { own, trials, returns } = this.#parts;
    const [inUse, trial] = [own.inUse(), await trials.kept()];
    const beside = inUse === null ? NONE : inUseShown(inUse);
    return {
      ...(trial === null ? beside : trialShown(trial)),
      ...used(inUse),
      redirect: returns.registered(),
      willLinkOwner: isOnOwnMachine && isByName,
      otherWays: { byName: isOnOwnMachine, company: false },
    };
  }

  /**
   * Put the client on trial in place of any before it, saying who saved it, then ask the provider whether it knows it;
   * false, and nothing changed, when it brings no secret and none that opens is kept for this very client.
   */
  async save({ clientId, secret, audience }: CopySignInSave, by: string): Promise<boolean> {
    const known = secret ?? (await this.#keptSecret(clientId));
    if (known === null) return false;
    const trial = await this.#parts.trials.keep({ id: clientId, audience, secret: known }, by);
    const refusal = await this.#refusalOf(trial);
    if (refusal !== null) await this.#parts.trials.fail(trial.attempt, { kind: 'wrongSecret', reason: refusal });
    return true;
  }

  /** Keep no client on trial; the one in use stays. */
  drop(): Promise<void> {
    return this.#parts.trials.drop();
  }

  /** Keep no client, in use or on trial: every session the one in use gave ends. */
  remove(): Promise<void> {
    return this.#parts.own.remove();
  }

  /** The secret kept for this client: the one on trial's, else the one in use's; null when none opens. */
  async #keptSecret(id: string): Promise<string | null> {
    const kept = [await this.#parts.trials.kept(), this.#parts.own.inUse()];
    const secrets = kept.map((client) => (client?.id === id ? client.secret() : null));
    return secrets.find((secret) => secret !== null) ?? null;
  }

  /** What the provider says when it does not know the client; null when it does, or, reported, could not be asked. */
  async #refusalOf(trial: KeptTrial): Promise<string | null> {
    try {
      return await this.#parts.providerOf(trial).refusedClient();
    } catch (error: unknown) {
      this.#parts.reporter.report(error, { source: 'sign-in trial' });
      return null;
    }
  }
}
