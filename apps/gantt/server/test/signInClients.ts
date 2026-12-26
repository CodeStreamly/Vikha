// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The two clients a copy keeps of its own, in memory: the one in use and the one on trial, the provider asked about the
 * one on trial, and setting them up over the three.
 *
 * @remarks
 * Every client is saved, and every trial passed, at `AT`; the n-th save is `attempt-n`. Pinned by
 * `test/smoke/signInClients.test.ts`.
 */
import type { ClientSigningIn, CopySignIn, TrialFailure } from '@vikha/domain';
import { OwnSignIn } from '../src/application/ownSignIn.ts';
import type { SignInReturns } from '../src/application/signInReturns.ts';
import { SignInSetup } from '../src/application/signInSetup.ts';
import type { SignInTrial } from '../src/application/signInTrial.ts';
import type { KeptClient, SignInAnswer, SignInAsked, SignInProof } from '../src/application/signInPorts.ts';
import type {
  CameBack,
  ClientInUse,
  ClientToTry,
  CopyClients,
  KeptTrial,
  PassingAccount,
  SignInTrials,
  TrialProvider,
} from '../src/application/signInTrialPorts.ts';
import type { OwnersPass } from '../src/domain/ownersPass.ts';
import { CountingSecrets } from './access.ts';
import { MemoryAccounts } from './connecting.ts';
import { makeCopyClient, makeGoogle, makeReturns } from './ownSignIn.ts';
import { KeptReports } from './serving.ts';

/** The moment every client is saved and every trial passed: the second the fakes' clock stands at. */
export const AT = '2027-01-15T08:00:00Z';

/** Dana's account of Acme, as a trial it passed keeps it. */
export function makePassing(over: Partial<PassingAccount> = {}): PassingAccount {
  return { name: 'Dana Reyes', email: 'dana@acme.example', domain: 'acme.example', ...over };
}

/** Dana's pass of `client-1` as her workspace keeps it, with these fields changed. */
export function makeOwnersPass(over: Partial<OwnersPass> = {}): OwnersPass {
  return { ...makePassing(), client: 'client-1', at: AT, ...over };
}

/** What a copy on its own machine that keeps no client says to one who entered by name, with these fields changed. */
export function makeView(over: Partial<CopySignIn> = {}): CopySignIn {
  return {
    ...{ state: 'none', clientId: null, audience: null, redirect: 'http://127.0.0.1:63300/auth/back' },
    ...{ setBy: null, setAt: null, tested: null, failure: null, inUse: null, willLinkOwner: true },
    otherWays: { byName: true, company: false },
    ...over,
  };
}

/** What it says of `client-2`, on trial for anyone's account since this person saved it. */
export function makeSavedView(setBy: string, over: Partial<CopySignIn> = {}): CopySignIn {
  return makeView({ state: 'saved', clientId: 'client-2', audience: 'anyone', setBy, setAt: AT, ...over });
}

/** `client-1`, which signs in Acme's people, with another client on trial or none, with these fields changed. */
export function makeSigningIn(over: Partial<ClientSigningIn> = {}): ClientSigningIn {
  return { clientId: 'client-1', audience: 'company', isOnTrial: false, isUnreadable: false, ...over };
}

/** What it says beside whichever client is shown of `client-1`, in use since Dana of Acme passed its trial. */
export function makeInUse(): Pick<CopySignIn, 'tested' | 'inUse'> {
  return {
    tested: { name: 'Dana Reyes', email: 'dana@acme.example', domain: 'acme.example', at: AT },
    inUse: makeSigningIn(),
  };
}

/** A client to put on trial: `client-2`, for one company's accounts. */
export function makeToTry(over: Partial<ClientToTry> = {}): ClientToTry {
  return { id: 'client-2', audience: 'company', secret: 'client-secret-2', ...over };
}

/** The client on trial in memory. */
export class MemoryTrials implements SignInTrials {
  trial: KeptTrial | null = null;
  /** How many were ever put on trial. */
  saves = 0;
  /** The client in use, which is tried again as it is kept. */
  used: () => ClientInUse | null = () => null;

  /** The one on trial. */
  kept(): Promise<KeptTrial | null> {
    return Promise.resolve(this.trial);
  }

  /** Put this one on trial, as the next attempt. */
  keep({ id, audience, secret }: ClientToTry, by: string): Promise<KeptTrial> {
    this.saves += 1;
    const attempt = `attempt-${String(this.saves)}`;
    const trial = { attempt, id, audience, set: { by, at: AT }, failure: null, secret: () => secret };
    this.trial = trial;
    return Promise.resolve(trial);
  }

  /** The client in use put on trial beside itself, as the next attempt, unless another is on trial. */
  async again(id: string): Promise<KeptTrial | null> {
    const client = this.used();
    if (this.trial !== null || client?.id !== id) return null;
    const secret = client.secret() ?? '';
    this.trial = { ...(await this.keep({ id, audience: client.audience.kind, secret }, '')), set: client.set };
    return this.trial;
  }

  /** Keep how it failed, while it is the one on trial. */
  fail(attempt: string, failure: TrialFailure): Promise<void> {
    if (this.trial?.attempt === attempt) this.trial = { ...this.trial, failure: { ...failure, at: AT } };
    return Promise.resolve();
  }

  /** Keep none. */
  drop(): Promise<void> {
    this.trial = null;
    return Promise.resolve();
  }
}

/** The copy's client in use in memory, and the trials it is taken from. */
export class MemoryClients implements CopyClients {
  client: ClientInUse | null;
  readonly trials = new MemoryTrials();
  /** What every change waits for. */
  until: Promise<undefined> = Promise.resolve(undefined);

  /** Keeping this client, or none. */
  constructor(client: ClientInUse | null = null) {
    this.client = client;
    this.trials.used = () => this.client;
  }

  /** The client in use. */
  kept(): Promise<ClientInUse | null> {
    return Promise.resolve(this.client);
  }

  /** The client of this trial taken into use, unless another is on trial since. */
  async keep(attempt: string, { name, email, domain }: PassingAccount): Promise<ClientInUse | null> {
    await this.until;
    const { trial } = this.trials;
    if (trial?.attempt !== attempt) return null;
    if (trial.audience === 'company' && domain === null) throw new RangeError('the account is of no company');
    const audience: KeptClient['audience'] =
      trial.audience === 'company' ? { kind: 'company', domain: domain ?? '' } : { kind: 'anyone' };
    const { id, set } = trial;
    this.client = { id, audience, set, tested: { name, email, at: AT }, secret: () => trial.secret() };
    this.trials.trial = null;
    return this.client;
  }

  /** Keep none, on trial neither. */
  async remove(): Promise<void> {
    await this.until;
    this.client = null;
    this.trials.trial = null;
  }
}

/** Take this client into use as a passed trial does: Dana saves it, and her account passes. */
export async function takeIntoUse(own: OwnSignIn, trials: MemoryTrials, client = makeCopyClient()): Promise<void> {
  const { audience, id } = client;
  const secret = client.secret() ?? '';
  const { attempt } = await trials.keep(makeToTry({ id, audience: audience.kind, secret }), 'Dana');
  await own.keep(attempt, makePassing({ domain: audience.kind === 'company' ? audience.domain : null }));
}

/** The provider asked about a client on trial, in memory: it knows every client until a test says what it answers. */
export class MemoryTrialProvider implements TrialProvider {
  /** Each client it was asked about: its id and the secret it was asked with. */
  readonly asked: (readonly [string, string | null])[] = [];
  /** What it says when it refuses the client; null while it knows it. */
  refusal: string | null = null;
  /** What asking it fails with, when it fails. */
  failure: Error | null = null;
  /** Who comes back from a trial, or how it failed there: Dana, her address vouched for, until a test says. */
  back: CameBack | TrialFailure = { account: makePassing(), unvouched: null };
  /** Each code it was asked to exchange, with the client's id and the proof's verifier. */
  readonly exchanged: (readonly [string, string, string])[] = [];
  /** What happens while it is asked. */
  meanwhile: () => Promise<unknown> = () => Promise.resolve();
  #trial: KeptTrial | null = null;

  /** This provider, asked with this client from now on. */
  askedWith(trial: KeptTrial): this {
    this.#trial = trial;
    return this;
  }

  /** What it says of the client. */
  refusedClient(): Promise<string | null> {
    this.asked.push([this.#trial?.id ?? '', this.#trial?.secret() ?? null]);
    return this.#answered(() => this.refusal);
  }

  /** Its page for the client, with everything it was asked in the query. */
  startUrl(asked: SignInAsked): string {
    const query = new URLSearchParams({ client_id: this.#trial?.id ?? '', ...asked });
    return `https://provider.example/start?${query.toString()}`;
  }

  /** Who came back with this code. */
  came({ code }: Omit<SignInAnswer, 'back'>, { verifier }: SignInProof): Promise<CameBack | TrialFailure> {
    this.exchanged.push([this.#trial?.id ?? '', code, verifier]);
    return this.#answered(() => this.back);
  }

  /** This answer, once what happens meanwhile has, unless asking fails. */
  async #answered<T>(answer: () => T): Promise<T> {
    await this.meanwhile();
    if (this.failure !== null) throw this.failure;
    return answer();
  }
}

/** What the sign-in is set up over: the client in use, those on trial, the provider, where its answers come. */
interface SetOver {
  readonly own: OwnSignIn;
  readonly trials: MemoryTrials;
  readonly provider: MemoryTrialProvider;
  readonly returns?: SignInReturns;
}

/** Setting up the copy's sign-in over these, and what it reported. */
export function setupOver({ own, trials, provider, returns = makeReturns() }: SetOver): {
  setup: SignInSetup;
  reports: KeptReports;
} {
  const reports = new KeptReports();
  const providerOf = (trial: KeptTrial): MemoryTrialProvider => provider.askedWith(trial);
  const parts = { own, trials, providerOf, returns, secrets: new CountingSecrets(), reporter: reports };
  return { setup: new SignInSetup(parts), reports };
}

/** A copy whose sign-in is being set up: the use case, its clients, the provider, and what it reported. */
export interface SettingUp {
  readonly setup: SignInSetup;
  readonly own: OwnSignIn;
  readonly clients: MemoryClients;
  readonly trials: MemoryTrials;
  readonly provider: MemoryTrialProvider;
  readonly reports: KeptReports;
}

/** Where the trials begin and their answers end up. */
export const BACK = 'https://vikha.local/auth/back';

/** The trial of the client with this id begun, as a page that shows it set at `AT` asks for it; none begun is a throw. */
export async function beginTrial(
  { setup }: Pick<SettingUp, 'setup'>,
  id = 'client-2',
): Promise<Exclude<Awaited<ReturnType<SignInTrial['begin']>>, string>> {
  const begun = await setup.trial.begin(BACK, { id, setAt: AT });
  if (typeof begun === 'string') throw new Error(`No trial began: ${begun}`);
  return begun;
}

/** A copy that uses this client (none by default), nothing on trial, its answers coming to these addresses. */
export async function openSettingUp(client: ClientInUse | null = null, returns = makeReturns()): Promise<SettingUp> {
  const [clients, provider] = [new MemoryClients(client), new MemoryTrialProvider()];
  const own = await OwnSignIn.open(clients, (kept) => ({
    identities: makeGoogle(undefined, { client: kept }).google,
    calendars: new MemoryAccounts(kept.id),
  }));
  const { trials } = clients;
  return { ...setupOver({ own, trials, provider, returns }), own, clients, trials, provider };
}
