// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Setting up the copy's own sign-in (#237): a client saved on trial, the one in use changed by nothing but a trial that
 * passed (`signInTrial.ts`) or its removal, and both read as Settings shows them.
 *
 * @remarks
 * The client is the whole copy's, and on a copy on its own machine each workspace is another person's: of whoever saved
 * or tried it one is told only what is their own, so no workspace shows the account of another's owner. The client names
 * only whoever passed its trial last; past another's pass one reads the pass their own workspace keeps (`ownersPass.ts`),
 * and without one the client is, to them, one not tried.
 *
 * @security the client's secret - kept as it comes, sealed by the store, and in nothing that is read back
 */
import type { CopySignIn, CopySignInSave } from '@vikha/domain';
import { passStanding, type OwnersPass } from '../domain/ownersPass.ts';
import { afterKept } from './afterSave.ts';
import { SignInTrial, type TrialParts } from './signInTrial.ts';
import type { ClientInUse, ClientSet, KeptTrial } from './signInTrialPorts.ts';

/** How the one who sets it up reached the copy: on its own machine or on a server, by a name or with an account. */
interface SetupAsker {
  readonly isOnOwnMachine: boolean;
  readonly isByName: boolean;
  /** Whether they may be told of this person, by the name or the address they are known by. */
  readonly knows: (who: string) => boolean;
  /** The pass their workspace keeps of its owner; none unless it does. */
  readonly passed?: OwnersPass | undefined;
}

/** The fields of the client shown. */
type Shown = Pick<CopySignIn, 'state' | 'clientId' | 'audience' | 'setBy' | 'setAt' | 'failure'>;

/** The fields of a copy that keeps no client. */
const NONE: Shown = { state: 'none', clientId: null, audience: null, setBy: null, setAt: null, failure: null };

/** Who saved a client and when, as they are read. */
function setOf({ by, at }: ClientSet): Pick<CopySignIn, 'setBy' | 'setAt'> {
  return { setBy: by, setAt: at };
}

/** Why a client on trial cannot be tried when the copy's key does not open its secret. */
const CLOSED = "This copy's key does not open the client's secret: enter it again";

/** How the client on trial stands and why, beside one that signs people in or not. */
function trialState(trial: KeptTrial, isBesideWorking: boolean): Pick<Shown, 'state' | 'failure'> {
  const { failure, set } = trial;
  if (trial.secret() !== null) return { state: failure === null ? 'saved' : 'failed', failure };
  if (!isBesideWorking) return { state: 'unreadable', failure };
  return { state: 'failed', failure: { kind: 'secretClosed', reason: CLOSED, at: failure?.at ?? set.at } };
}

/** The client on trial, as it is shown beside the one in use. */
function trialShown(trial: KeptTrial, inUse: ClientInUse | null): Shown {
  const { id, audience, set } = trial;
  const isBesideWorking = inUse !== null && inUse.secret() !== null;
  return { ...trialState(trial, isBesideWorking), clientId: id, audience, ...setOf(set) };
}

/** The client in use, as it is shown while none is on trial: `on` names who passed its trial, so one nobody tried is `saved`. */
function inUseShown(client: ClientInUse, tested: ClientInUse['tested']): Shown {
  const state = tested === null ? 'saved' : 'on';
  const audience = client.audience.kind;
  const shown = { clientId: client.id, audience, failure: null, ...setOf(client.set) };
  return { state: client.secret() === null ? 'unreadable' : state, ...shown };
}

/** Whether the client on trial is the one in use as it is kept, tried again, and no change of it. */
function isTriedAgain(client: ClientInUse, trial: KeptTrial | null): boolean {
  if (trial?.id !== client.id || trial.audience !== client.audience.kind) return false;
  return trial.set.at === client.set.at && trial.set.by === client.set.by && trial.secret() === client.secret();
}

/** The client that signs people in, as it is read beside whichever is shown. */
function signingIn(client: ClientInUse, trial: KeptTrial | null): CopySignIn['inUse'] {
  const { id, audience } = client;
  const [isOnTrial, isUnreadable] = [isTriedAgain(client, trial), client.secret() === null];
  return { clientId: id, audience: audience.kind, isOnTrial, isUnreadable };
}

/** Who passed the trial of the client in use, with the company it lets in; null when nobody did, or none is in use. */
function passedOf(client: ClientInUse | null, tested: ClientInUse['tested']): CopySignIn['tested'] {
  if (client === null || tested === null) return null;
  const { audience } = client;
  return { ...tested, domain: audience.kind === 'company' ? audience.domain : null };
}

/** Somebody as they are kept, when the asker may be told of them; null otherwise, as for nobody. */
function toldOf<T>(somebody: T | null, isKnown: (one: T) => boolean): T | null {
  return somebody !== null && isKnown(somebody) ? somebody : null;
}

/** Who passed the trial of the client in use, as the asker is told: the last who did, else their own workspace's owner. */
function testedFor(client: ClientInUse | null, { knows, passed }: SetupAsker): ClientInUse['tested'] {
  if (client === null) return null;
  return toldOf(client.tested, ({ email }) => knows(email)) ?? passStanding(passed, client);
}

/** The copy's own sign-in, set up by who may (`interface/signInSetup.ts`). */
export class SignInSetup {
  /** Trying the client on trial. */
  readonly trial: SignInTrial;
  readonly #parts: TrialParts;

  /** Over these parts. */
  constructor(parts: TrialParts) {
    this.trial = new SignInTrial(parts);
    this.#parts = parts;
  }

  /** How the copy's own sign-in stands, as Settings shows it to this asker. */
  async view(asker: SetupAsker): Promise<CopySignIn> {
    const { isOnOwnMachine, isByName, knows } = asker;
    const { own, trials, returns } = this.#parts;
    const [inUse, trial] = [own.inUse(), await trials.kept()];
    const tested = testedFor(inUse, asker);
    const beside = inUse === null ? NONE : inUseShown(inUse, tested);
    const shown = trial === null ? beside : trialShown(trial, inUse);
    return {
      ...shown,
      setBy: toldOf(shown.setBy, knows),
      tested: passedOf(inUse, tested),
      inUse: inUse === null ? null : signingIn(inUse, trial),
      redirect: returns.registered(),
      willLinkOwner: isOnOwnMachine && isByName,
      otherWays: { byName: isOnOwnMachine, company: false },
    };
  }

  /**
   * Put the client on trial in place of any before it, saying who saved it, then ask the provider whether it knows it;
   * false, and nothing changed, when it brings no secret and none that opens is kept for this very client.
   *
   * @throws LostAnswerError when the client was kept, and that the provider does not know it could not be.
   */
  async save({ clientId, secret, audience }: CopySignInSave, by: string): Promise<boolean> {
    const known = secret ?? (await this.#keptSecret(clientId));
    if (known === null) return false;
    const trial = await this.#parts.trials.keep({ id: clientId, audience, secret: known }, by);
    const refusal = await this.#refusalOf(trial);
    if (refusal === null) return true;
    await afterKept(() => this.#parts.trials.fail(trial.attempt, { kind: 'wrongSecret', reason: refusal }));
    return true;
  }

  /** Keep no client on trial, the one in use stays; false when none was. */
  async drop(): Promise<boolean> {
    if ((await this.#parts.trials.kept()) === null) return false;
    await this.#parts.trials.drop();
    return true;
  }

  /** Keep no client, in use or on trial: every session the one in use gave ends; false when none was. */
  async remove(): Promise<boolean> {
    const { own, trials } = this.#parts;
    if (own.inUse() === null && (await trials.kept()) === null) return false;
    await own.remove();
    return true;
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
