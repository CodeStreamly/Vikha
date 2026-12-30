// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The copy's own sign-in as the server answers it, and a server that keeps one, all invented.
 *
 * @remarks
 * `client-1` is in use for Acme's accounts since Dana passed its trial, `client-2` is on trial for any account. The
 * server's own test data of the same shape is `server/test/signInClients.ts`; both are held to `CopySignIn`.
 */
import type { ClientSigningIn, CopySignIn, CopySignInSave } from '@vikha/domain';
import type { GoogleSignIn } from '../../design-system/index.d.ts';
import type { CopySignInStore } from '../src/application/copySignIn.ts';
import { makeEmail } from './fixtures.ts';

/** When every client is saved and every trial answered. */
export const AT = '2027-01-15T08:00:00Z';

/** A copy on its own machine that keeps no client, as one who entered by a name reads it, with these fields changed. */
export function makeCopySignIn(over: Partial<CopySignIn> = {}): CopySignIn {
  const nobody = { setBy: null, setAt: null, tested: null, failure: null, inUse: null };
  const here = { redirect: 'http://127.0.0.1:63300/auth/back', otherWays: { byName: true, company: false } };
  return { state: 'none', clientId: null, audience: null, ...nobody, ...here, willLinkOwner: true, ...over };
}

/** `client-1` in use, and shown while none is on trial. */
export function makeInUse(over: Partial<CopySignIn> = {}): CopySignIn {
  return makeCopySignIn({
    ...{ state: 'on', clientId: 'client-1', audience: 'company', setBy: 'Dana Reyes', setAt: AT },
    tested: { name: 'Dana Reyes', email: makeEmail('dana'), domain: 'acme.example', at: AT },
    inUse: makeSigningIn(),
    ...over,
  });
}

/** `client-2` saved and not tried, with none in use. */
export function makeSaved(over: Partial<CopySignIn> = {}): CopySignIn {
  return makeCopySignIn({
    ...{ state: 'saved', clientId: 'client-2', audience: 'anyone', setBy: 'Omar Reed', setAt: AT },
    ...over,
  });
}

/** `client-2` whose trial Omar cancelled at the provider, beside `client-1` in use. */
export function makeFailedBeside(over: Partial<CopySignIn> = {}): CopySignIn {
  const { tested, inUse } = makeInUse();
  return makeSaved({
    ...{ state: 'failed', failure: { kind: 'cancelled', reason: '', at: AT }, tested, inUse },
    ...over,
  });
}

/** Answers that are no sign-in of a copy: each with one field missing, of another type, of no known value, or at odds with another. */
export function makeUnreadable(): object[] {
  const [failed, used] = [makeFailedBeside(), makeInUse()];
  return [
    ...[{}, { ...used, state: 'testing' }, { ...used, clientId: 7 }, { ...used, audience: 'team' }],
    ...[
      { ...used, redirect: null },
      { ...used, setBy: undefined },
      { ...used, setAt: 7 },
      { ...used, tested: 'Dana' },
      { ...used, tested: null },
    ],
    ...[
      { ...used, tested: { ...used.tested, domain: 7 } },
      { ...used, tested: { ...used.tested, at: null } },
      { ...used, tested: { ...used.tested, name: undefined } },
      { ...used, tested: { ...used.tested, email: null } },
    ],
    ...[
      { ...failed, failure: { kind: 'odd', reason: '', at: AT } },
      { ...failed, failure: { kind: 'failed', reason: '' } },
      { ...failed, failure: { kind: 'failed', at: AT } },
    ],
    ...[
      { ...used, inUse: { clientId: 'client-1' } },
      { ...used, inUse: { ...makeSigningIn(), isOnTrial: undefined } },
      { ...used, inUse: { ...makeSigningIn(), isUnreadable: 'no' } },
      { ...used, inUse: undefined },
      { ...used, willLinkOwner: 'yes' },
    ],
    ...[
      { ...used, otherWays: null },
      { ...used, otherWays: { byName: true } },
      { ...used, otherWays: { company: true } },
    ],
  ];
}

/** What GanttApp is handed of a copy that keeps no client, its acts apart. */
export function makeNoneShown(): Partial<GoogleSignIn> {
  return {
    ...{ state: 'none', clientId: null, audience: null, set: null, tested: null, failed: null, inUse: null },
    ...{ redirect: 'http://127.0.0.1:63300/auth/back', becomesOwner: true },
    otherWays: { byName: true, company: false },
  };
}

/** A server that keeps this sign-in (null: not this person's to set up) and answers each act with it, or refuses. */
export class FakeCopySignIn implements CopySignInStore {
  kept: CopySignIn | null;
  /** What every call is refused with; null while none is. */
  refusal: Error | null = null;
  /** What every act alone is refused with, a read still answered; null while none is. */
  actRefusal: Error | null = null;
  /** What it keeps once an act is done; the same as before unless given. */
  after: CopySignIn | null = null;
  readonly calls: string[] = [];
  readonly saved: CopySignInSave[] = [];

  /** Keeping this one. */
  constructor(kept: CopySignIn | null) {
    this.kept = kept;
  }

  /** What it keeps. */
  async read(): Promise<CopySignIn | null> {
    this.#called('read');
    return this.kept;
  }

  /** The client saved: what the test says it keeps from then on. */
  async save(client: CopySignInSave): Promise<CopySignIn> {
    this.saved.push(client);
    return this.#answered('save');
  }

  /** The one on trial dropped. */
  async drop(): Promise<CopySignIn> {
    return this.#answered('drop');
  }

  /** Every one removed. */
  async remove(): Promise<CopySignIn> {
    return this.#answered('remove');
  }

  #called(name: string): void {
    this.calls.push(name);
    if (this.refusal !== null) throw this.refusal;
  }

  #answered(name: string): CopySignIn {
    this.#called(name);
    if (this.actRefusal !== null) throw this.actRefusal;
    this.kept = this.after ?? this.kept;
    if (this.kept === null) throw new Error('Nobody may set it up');
    return this.kept;
  }
}

/** `client-1`, which signs in Acme's people beside another client on trial, with these fields changed. */
export function makeSigningIn(over: Partial<ClientSigningIn> = {}): ClientSigningIn {
  const alone = { isOnTrial: false, isUnreadable: false };
  return { ...alone, clientId: 'client-1', audience: 'company', ...over };
}
