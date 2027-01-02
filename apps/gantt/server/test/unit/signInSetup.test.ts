// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Setting up the copy's own sign-in: every state it reads back, a client saved on trial beside the one in use, the
 * secret kept when none is typed, and what the provider says of a client just saved.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { LostAnswerError } from '../../src/application/ports.ts';
import type { ClientInUse } from '../../src/application/signInTrialPorts.ts';
import { awayAfter } from '../awayAfter.ts';
import { makeCopyClient } from '../ownSignIn.ts';
import {
  AT,
  makeInUse,
  makeSavedView,
  makeSigningIn,
  makeToTry,
  makeView,
  openSettingUp as setting,
} from '../signInClients.ts';

/** Dana, who entered a copy on its own machine by her name, and may be told of everybody. */
const BY_NAME = { isOnOwnMachine: true, isByName: true, knows: () => true };

/** What is saved in most tests: `client-2` for anyone, its secret typed. */
const SAVE = { clientId: 'client-2', secret: 'client-secret-2', audience: 'anyone' } as const;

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

test('a client in use for anyone names no company', async () => {
  const { setup } = await setting(makeCopyClient({ audience: { kind: 'anyone' } }));
  const { audience, tested, inUse } = await setup.view(BY_NAME);
  assert.deepEqual([audience, tested?.domain, inUse?.audience], ['anyone', null, 'anyone']);
});

test('a client in use that nobody tried is saved and not tried, with itself as the one people sign in with', async () => {
  const { setup } = await setting(makeCopyClient({ tested: null }));
  const inUse = makeSigningIn();
  assert.deepEqual(
    await setup.view(BY_NAME),
    makeView({ state: 'saved', clientId: 'client-1', audience: 'company', ...SET, inUse }),
  );
});

/** What is said of `client-2` on trial, its secret not opened, beside this client in use, tried before or not. */
async function closedBeside(inUse: ClientInUse | null) {
  const { setup, trials } = await setting(inUse);
  const closed = { ...(await trials.keep(makeToTry(), 'Omar')), secret: () => null };
  const failure = { kind: 'cancelled', reason: '', at: AT } as const;
  const seen: Awaited<ReturnType<typeof setup.view>>[] = [];
  for (const trial of [closed, { ...closed, failure }]) {
    trials.trial = trial;
    seen.push(await setup.view(BY_NAME));
  }
  return seen.map(({ state, clientId, failure: why, inUse: used }) => [state, clientId, why, used?.clientId]);
}

test("#763: a client on trial whose secret the copy's key does not open has failed while another signs people in", async () => {
  const reason = "This copy's key does not open the client's secret: enter it again";
  const failed = ['failed', 'client-2', { kind: 'secretClosed', reason, at: AT }, 'client-1'];
  assert.deepEqual(await closedBeside(makeCopyClient()), [failed, failed]);
});

test('it is unreadable, tried before or not, while no other signs people in', async () => {
  const cancelled = { kind: 'cancelled', reason: '', at: AT };
  assert.deepEqual(await closedBeside(null), [
    ['unreadable', 'client-2', null, undefined],
    ['unreadable', 'client-2', cancelled, undefined],
  ]);
  const states = (await closedBeside(makeCopyClient({ secret: () => null }))).map(([state]) => state);
  assert.deepEqual(states, ['unreadable', 'unreadable']);
});

test('#430: the client in use tried again is said to be the one on trial; its new secret, or whom it lets in, is a change of it', async () => {
  const { setup, trials } = await setting(makeCopyClient());
  const again = await trials.again('client-1');
  const said = [(await setup.view(BY_NAME)).inUse?.isOnTrial];
  assert.ok(again);
  const changes = [
    { secret: () => 'client-secret-new' },
    { audience: 'anyone' as const },
    { set: { by: 'Omar', at: again.set.at } },
    { set: { by: again.set.by, at: '2027-01-15T08:05:00Z' } },
    { id: 'client-2' },
  ];
  for (const change of changes) {
    trials.trial = { ...again, ...change };
    said.push((await setup.view(BY_NAME)).inUse?.isOnTrial);
  }
  assert.deepEqual(said, [true, false, false, false, false, false]);
});

test('#751: beside a client on trial it is said that the secret of the one in use no longer opens', async () => {
  const { setup } = await setting(makeCopyClient({ secret: () => null }));
  await setup.save(SAVE, 'Dana');
  const { state, clientId, inUse } = await setup.view(BY_NAME);
  assert.deepEqual([state, clientId, inUse], ['saved', 'client-2', makeSigningIn({ isUnreadable: true })]);
});

test('dropping and removing say whether there was a client to forget', async () => {
  const { setup } = await setting(makeCopyClient());
  const said = [await setup.drop()];
  await setup.save(SAVE, 'Dana');
  said.push(await setup.drop(), await setup.remove(), await setup.remove(), await setup.drop());
  await setup.save(SAVE, 'Dana');
  assert.deepEqual([...said, await setup.remove()], [false, true, true, false, false, true]);
});

test("a client in use whose secret the copy's key does not open is unreadable, and still the one in use", async () => {
  const { setup } = await setting(makeCopyClient({ secret: () => null }));
  const { state, inUse } = await setup.view(BY_NAME);
  assert.deepEqual([state, inUse], ['unreadable', makeSigningIn({ isUnreadable: true })]);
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
  const byAccount = await setup.view({ ...BY_NAME, isByName: false });
  const onServer = await setup.view({ ...BY_NAME, isOnOwnMachine: false });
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
    [
      [['client-2', 'client-secret-2']],
      'failed',
      { kind: 'wrongSecret', reason: 'The OAuth client was not found.', at: AT },
    ],
  );
});

test('a client that was kept is told as maybe kept when what the provider said of it could not be', async () => {
  const { setup, provider, trials } = await setting();
  provider.refusal = 'The OAuth client was not found.';
  awayAfter([trials, 'keep'], [trials, 'fail']);
  await assert.rejects(setup.save(SAVE, 'Dana'), LostAnswerError);
  assert.equal(trials.trial?.id, 'client-2');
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
