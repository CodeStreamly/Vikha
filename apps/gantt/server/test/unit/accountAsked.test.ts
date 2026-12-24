// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * An account in no workspace of the copy (#388): known by its live session where the copy asks for an account alone,
 * nobody everywhere else; and one with an open invitation keeps the session it signs in with.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { SignInService } from '../../src/application/signIn.ts';
import type { Admission, Exchanged, SignedIn, SignInAnswer, SignInProof } from '../../src/application/signInPorts.ts';
import { CountingSecrets } from '../access.ts';
import { openKeptCopy } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { makeAnswer, makeProof, makeSession, makeSignedIn, MemoryIdentities } from '../signingIn.ts';

/** Omar's account: in no workspace of the copy. */
function makeOmar(over: Partial<SignedIn> = {}): SignedIn {
  return makeSignedIn({ id: 'person-2', email: makeEmail('omar'), name: 'Omar', ...over });
}

/** A sign-in server that asks whether the copy lets the account in before it gives a session, and keeps the answer. */
class AskingIdentities extends MemoryIdentities {
  /** Whether the copy let the account in. */
  readonly told: boolean[] = [];
  readonly #asked: SignedIn;

  /** Over this account. */
  constructor(account: SignedIn) {
    super(account);
    this.#asked = account;
  }

  /** The session, once the copy was asked. */
  override async exchange(answer: SignInAnswer, proof: SignInProof, admission?: Admission): Promise<Exchanged> {
    this.told.push((await admission?.(this.#asked)) === null);
    return super.exchange(answer, proof);
  }
}

/** Sign-in into Acme, where these addresses have an open invitation. */
async function signingInto(identities: MemoryIdentities, invited: readonly string[] = []): Promise<SignInService> {
  const { door } = await openKeptCopy();
  const isInvited = (email: string): Promise<boolean> => Promise.resolve(invited.includes(email));
  return new SignInService(identities, new CountingSecrets(), { ...door, isInvited });
}

/** A server where this account's session is live. */
function liveAs(account: SignedIn): MemoryIdentities {
  const identities = new MemoryIdentities(account);
  identities.live.set('access-1', account);
  return identities;
}

test('AC4: an account in no workspace is known by its live session, and belongs nowhere', async () => {
  const signIn = await signingInto(liveAs(makeOmar()));
  const [account, member] = [await signIn.account(makeSession()), await signIn.who({ access: 'access-1' })];
  assert.deepEqual([account, member], [{ person: makeOmar(), renewed: null }, null]);
});

test('AC4: an open invitation gives its account no place in a workspace: it is still nobody there', async () => {
  const signIn = await signingInto(liveAs(makeOmar()), [makeEmail('omar')]);
  assert.equal(await signIn.who(makeSession()), null);
});

test('AC4: an account whose address nobody vouches for, or made with a password, is not known', async () => {
  const [unproven, own] = [makeOmar({ emailVerified: false }), makeOmar({ ways: ['email'] })];
  const known = [unproven, own].map(async (one) => (await signingInto(liveAs(one))).account({ access: 'access-1' }));
  assert.deepEqual(await Promise.all(known), [null, null]);
});

test('AC4: a session that ended names no account, and a request with none neither', async () => {
  const signIn = await signingInto(new MemoryIdentities(makeOmar()));
  assert.deepEqual([await signIn.account({ access: 'access-1' }), await signIn.account({})], [null, null]);
});

test('AC4: an account whose access token ran out is known by the session renewed', async () => {
  const signIn = await signingInto(new MemoryIdentities(makeOmar()));
  const renewed = makeSession({ access: 'access-2', refresh: 'refresh-2' });
  assert.deepEqual(await signIn.account(makeSession()), { person: makeOmar(), renewed });
});

test('AC4: an account is known with whether it is in a workspace by one check of its token', async () => {
  const [omars, danas] = [liveAs(makeOmar()), liveAs(makeSignedIn())];
  const omar = await (await signingInto(omars)).standing({ access: 'access-1' });
  const dana = await (await signingInto(danas)).standing({ access: 'access-1' });
  assert.deepEqual(omar, { person: makeOmar(), renewed: null, isIn: false });
  assert.deepEqual(dana, { person: makeSignedIn(), renewed: null, isIn: true });
  assert.deepEqual([omars.checked, danas.checked], [['access-1'], ['access-1']]);
});

test('AC4: a session that ended, or whose address nobody vouches for, has no standing', async () => {
  const [ended, unproven] = [new MemoryIdentities(makeOmar()), liveAs(makeSignedIn({ emailVerified: false }))];
  const asked = [ended, unproven].map(async (one) => (await signingInto(one)).standing({ access: 'access-1' }));
  assert.deepEqual(await Promise.all(asked), [null, null]);
});

test('AC3: an account in no workspace with an open invitation signs in and keeps its session', async () => {
  const identities = new AskingIdentities(makeOmar());
  const signIn = await signingInto(identities, [makeEmail('omar')]);
  const finished = await signIn.finish(makeAnswer(), makeProof());
  assert.deepEqual([finished.ok, identities.told, identities.ended], [true, [true], []]);
});

test('AC4: an account in no workspace, nor invited, is refused, by the server that asks first too', async () => {
  const identities = new AskingIdentities(makeOmar());
  const finished = await (await signingInto(identities, [makeEmail('lina')])).finish(makeAnswer(), makeProof());
  assert.deepEqual([finished.ok, identities.told, identities.ended], [false, [false], ['access-1']]);
});

test('AC3: an invitation lets in no account whose address nobody vouches for', async () => {
  const identities = new AskingIdentities(makeOmar({ emailVerified: false }));
  const finished = await (await signingInto(identities, [makeEmail('omar')])).finish(makeAnswer(), makeProof());
  assert.deepEqual([finished.ok, identities.told, identities.ended], [false, [false], ['access-1']]);
});
