// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The state that takes a sign-in's answer on: only one this copy made, within ten minutes, leads anywhere, and only to
 * an address of its own.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { SignInService } from '../../src/application/signIn.ts';
import { SignInReturns } from '../../src/application/signInReturns.ts';
import { returnAddresses } from '../../src/domain/copyAddress.ts';
import { Sealer } from '../../src/infrastructure/sealing.ts';
import { CountingSecrets, StoppedMoment } from '../access.ts';
import { openKeptCopy } from '../copying.ts';
import { makeGoogle, makeReturns, MemoryProvider, NOW, stopTheClock } from '../ownSignIn.ts';
import { makeAnswer } from '../signingIn.ts';
import { makeKey } from '../workspaces.ts';

stopTheClock();

/** The address the tests' copy is opened at by name. */
const HERE = 'https://vikha.local/auth/back';

/** Dana's sign-in into the kept copy with its own client. */
async function ownService(provider = new MemoryProvider()): Promise<SignInService> {
  return new SignInService(makeGoogle(provider).google, new CountingSecrets(), (await openKeptCopy()).door);
}

test('a state leads back to the address its sign-in began at, for ten minutes and no longer', () => {
  const moment = new StoppedMoment(NOW);
  const returns = makeReturns(moment);
  const state = returns.state('secret-2', HERE);
  const fresh = returns.backOf(state);
  moment.at = NOW + 600;
  const last = returns.backOf(state);
  moment.at = NOW + 601;
  assert.deepEqual([fresh, last, returns.backOf(state)], [HERE, HERE, null]);
});

test('a state changed anywhere, cut, empty, or made by a copy with another key leads nowhere', () => {
  const returns = makeReturns();
  const state = returns.state('secret-2', HERE);
  const [, , , mark = ''] = state.split('~');
  const other = new SignInReturns(
    returnAddresses(['vikha.local'], '63300'),
    new Sealer(makeKey(9)),
    new StoppedMoment(NOW),
  );
  const states = [
    state.replace('vikha.local', 'evil.example'),
    state.replace(String(NOW), String(NOW + 999)),
    state.replace('secret-2', 'secret-9'),
    state.slice(0, -1),
    ...[`${HERE}~${String(NOW)}~secret-2`, `~${mark}`, mark, '', '~'],
    other.state('secret-2', HERE),
  ];
  assert.deepEqual(
    states.map((one) => returns.backOf(one)),
    states.map(() => null),
  );
});

test('a state this copy made for an address that is not its own leads nowhere', () => {
  const returns = makeReturns();
  const foreign = ['https://evil.example/auth/back', 'http://127.0.0.1:9999/auth/back', 'http://vikha.local/auth/back'];
  assert.deepEqual(
    foreign.map((back) => returns.backOf(returns.state('secret-2', back))),
    [null, null, null],
  );
});

test("the copy's mark of a name is never its mark of a state", () => {
  const sealer = new Sealer(makeKey());
  assert.deepEqual(
    [sealer.isReturnMark('Ola', sealer.mark('Ola')), sealer.isReturnMark('Ola', sealer.markReturn('Ola'))],
    [false, true],
  );
});

test('a sign-in begun by name goes to Google with the registered address, and its state holds where it began', async () => {
  const service = await ownService();
  const begun = service.begin('google', HERE);
  const query = new URL(begun?.url ?? '').searchParams;
  const state = query.get('state') ?? '';
  assert.deepEqual(
    [
      query.get('redirect_uri'),
      state === begun?.proof.state,
      service.belongsAt(state, 'http://127.0.0.1:63300/auth/back'),
    ],
    ['http://127.0.0.1:63300/auth/back', true, HERE],
  );
});

test('the code brought to the address the sign-in began at is exchanged with the registered address', async () => {
  const provider = new MemoryProvider();
  const service = await ownService(provider);
  const proof = service.begin('google', HERE)?.proof;
  assert.ok(proof);
  const finished = await service.finish(makeAnswer({ state: proof.state, back: HERE }), proof);
  assert.deepEqual(
    [finished.ok && finished.person.email, provider.asked[0]?.form['redirect_uri']],
    ['dana@acme.example', 'http://127.0.0.1:63300/auth/back'],
  );
});
