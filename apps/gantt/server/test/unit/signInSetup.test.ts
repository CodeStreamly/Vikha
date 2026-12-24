// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Setting up the copy's own sign-in: every state it reads back, a client saved on trial beside the one in use, the
 * secret kept when none is typed, and what the provider says of a client just saved.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { OwnSignIn } from '../../src/application/ownSignIn.ts';
import type { SignInSetup } from '../../src/application/signInSetup.ts';
import type { ClientInUse } from '../../src/application/signInTrialPorts.ts';
import { MemoryAccounts } from '../connecting.ts';
import { makeCopyClient, makeGoogle } from '../ownSignIn.ts';
import type { KeptReports } from '../serving.ts';
import {
  AT,
  makeInUse,
  makeSavedView,
  makeToTry,
  makeView,
  MemoryClients,
  MemoryTrialProvider,
  setupOver,
  type MemoryTrials,
} from '../signInClients.ts';

/** Dana, who entered a copy on its own machine by her name. */
const BY_NAME = { isOnOwnMachine: true, isByName: true };

/** What is saved in most tests: `client-2` for anyone, its secret typed. */
const SAVE = { clientId: 'client-2', secret: 'client-secret-2', audience: 'anyone' } as const;

/** A copy being set up: the use case, its clients, the provider, and what it reported. */
interface Setting {
  readonly setup: SignInSetup;
  readonly own: OwnSignIn;
  readonly trials: MemoryTrials;
  readonly provider: MemoryTrialProvider;
  readonly reports: KeptReports;
}

/** A copy that uses this client (none by default), nothing on trial. */
async function setting(client: ClientInUse | null = null): Promise<Setting> {
  const [clients, provider] = [new MemoryClients(client), new MemoryTrialProvider()];
  const own = await OwnSignIn.open(clients, (kept) => ({
    identities: makeGoogle(undefined, { client: kept }).google,
    calendars: new MemoryAccounts(kept.id),
  }));
  const { trials } = clients;
  return { ...setupOver(own, trials, provider), own, trials, provider };
}

/** What it says of who saved the client shown. */
const SET = { setBy: 'Dana', setAt: AT };

test('a copy that keeps no client says so, with the address to register and the ways in', async () => {
  const { setup } = await setting();
  assert.deepEqual(await setup.view(BY_NAME), makeView());
});

test('a client saved is on trial, neither tried nor in use, with who saved it and when', async () => {
  const { setup, own } = await setting();
  const isKept = await setup.save(SAVE, 'Dana');
  assert.deepEqual([isKept, await setup.view(BY_NAME), own.identities()], [true, makeSavedView('Dana'), null]);
});

test('the client in use is on, for whom, and by whom it was tried', async () => {
  const { setup } = await setting(makeCopyClient());
  const on = makeView({ state: 'on', clientId: 'client-1', audience: 'company', ...SET, ...makeInUse() });
  assert.deepEqual(await setup.view(BY_NAME), on);
});

test('a client in use for anyone names no company, and one nobody tried names nobody', async () => {
  const { setup } = await setting(makeCopyClient({ audience: { kind: 'anyone' } }));
  const untried = await setting(makeCopyClient({ tested: null }));
  const [anyone, nobody] = [await setup.view(BY_NAME), await untried.setup.view(BY_NAME)];
  assert.deepEqual(
    [anyone.audience, anyone.tested?.domain, anyone.inUse?.audience, nobody.state, nobody.tested],
    ['anyone', null, 'anyone', 'on', null],
  );
});

test("a client in use whose secret the copy's key does not open is unreadable, and still the one in use", async () => {
  const { setup } = await setting(makeCopyClient({ secret: () => null }));
  const { state, inUse } = await setup.view(BY_NAME);
  assert.deepEqual([state, inUse], ['unreadable', { clientId: 'client-1', audience: 'company' }]);
});

test('a client on trial is the one shown, beside the one in use, which signs people in as before', async () => {
  const { setup, own } = await setting(makeCopyClient());
  const before = own.identities();
  await setup.save(SAVE, 'Omar');
  assert.deepEqual(await setup.view(BY_NAME), makeSavedView('Omar', makeInUse()));
  assert.equal(own.identities(), before);
});

test('one who came with an account is not told theirs becomes the owner’s; on a server no name lets in', async () => {
  const { setup } = await setting();
  const byAccount = await setup.view({ isOnOwnMachine: true, isByName: false });
  const onServer = await setup.view({ isOnOwnMachine: false, isByName: true });
  assert.deepEqual(
    [byAccount, onServer],
    [
      makeView({ willLinkOwner: false }),
      makeView({ willLinkOwner: false, otherWays: { byName: false, company: false } }),
    ],
  );
});

test('a client the provider does not know has failed, with its sentence, asked with the secret typed', async () => {
  const { setup, provider } = await setting();
  provider.refusal = 'The OAuth client was not found.';
  await setup.save(SAVE, 'Dana');
  const { state, failure } = await setup.view(BY_NAME);
  assert.deepEqual(
    [provider.asked, state, failure],
    [[['client-2', 'client-secret-2']], 'failed', { kind: 'wrongSecret', reason: 'The OAuth client was not found.' }],
  );
});

test('a provider that cannot be asked leaves the client saved, and is reported', async () => {
  const { setup, provider, reports } = await setting();
  provider.failure = new Error('the network is away');
  const isKept = await setup.save(SAVE, 'Dana');
  const { state, failure } = await setup.view(BY_NAME);
  assert.deepEqual([isKept, state, failure], [true, 'saved', null]);
  assert.deepEqual(reports.reports, [[provider.failure, { source: 'sign-in trial' }]]);
});

test('an answer about a client replaced while it was asked for says nothing of the one that replaced it', async () => {
  const { setup, trials, provider } = await setting();
  provider.refusal = 'The OAuth client was not found.';
  provider.meanwhile = () => trials.keep(makeToTry({ id: 'client-3' }), 'Omar');
  await setup.save(SAVE, 'Dana');
  const { state, clientId, failure } = await setup.view(BY_NAME);
  assert.deepEqual([state, clientId, failure], ['saved', 'client-3', null]);
});

test('no secret typed keeps the one of the client on trial, else of the one in use, by its id alone', async () => {
  const { setup, trials } = await setting(makeCopyClient());
  const kept = [await setup.save({ ...SAVE, clientId: 'client-1', secret: null }, 'Dana'), trials.trial?.secret()];
  await setup.save({ ...SAVE, clientId: 'client-1', secret: 'client-secret-9' }, 'Dana');
  const later = [await setup.save({ ...SAVE, clientId: 'client-1', secret: null }, 'Dana'), trials.trial?.secret()];
  assert.deepEqual([kept, later, trials.saves], [[true, 'client-secret-1'], [true, 'client-secret-9'], 3]);
});

test('no secret typed for another client, or for one whose secret does not open, puts nothing on trial', async () => {
  const [other, closed] = [await setting(makeCopyClient()), await setting(makeCopyClient({ secret: () => null }))];
  const kept = [
    await other.setup.save({ ...SAVE, secret: null }, 'Dana'),
    await closed.setup.save({ ...SAVE, clientId: 'client-1', secret: null }, 'Dana'),
  ];
  assert.deepEqual([kept, other.trials.saves, closed.trials.saves], [[false, false], 0, 0]);
});

test('no secret typed where the one on trial does not open keeps the one in use of the same client', async () => {
  const { setup, trials } = await setting(makeCopyClient());
  await setup.save({ ...SAVE, clientId: 'client-1' }, 'Dana');
  if (trials.trial !== null) trials.trial = { ...trials.trial, secret: () => null };
  const isKept = await setup.save({ ...SAVE, clientId: 'client-1', secret: null }, 'Dana');
  assert.deepEqual([isKept, trials.trial?.secret()], [true, 'client-secret-1']);
});

test('a trial dropped leaves the client in use; the client removed takes the trial with it', async () => {
  const { setup, own } = await setting(makeCopyClient());
  await setup.save(SAVE, 'Dana');
  await setup.drop();
  const dropped = await setup.view(BY_NAME);
  await setup.save(SAVE, 'Dana');
  await setup.remove();
  assert.deepEqual([dropped.state, dropped.clientId], ['on', 'client-1']);
  assert.deepEqual([await setup.view(BY_NAME), own.identities()], [makeView(), null]);
});
