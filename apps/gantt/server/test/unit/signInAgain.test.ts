// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The client in use tried again while no other is on trial (#430): it signs people in all the while, and nothing of the
 * trial is kept until an answer to it comes.
 *
 * @remarks
 * `client-1` is in use for Acme's accounts since Dana passed its trial; Omar of Acme comes back from the provider.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { makeEmail } from '../factories.ts';
import { makeCopyClient } from '../ownSignIn.ts';
import { AT, BACK, beginTrial, makePassing, makeToTry, openSettingUp, type SettingUp } from '../signInClients.ts';

/** Omar's account of Acme. */
const OMARS = makePassing({ name: 'Omar Reed', email: makeEmail('omar') });

/** `client-1` tried again to its end, this happening before the answer is finished: the copy after it, and who passed. */
async function triedAgain(before: (copy: SettingUp) => unknown = () => null, came: object = { code: 'code-1' }) {
  const copy = await openSettingUp(makeCopyClient());
  copy.provider.back = { account: OMARS, unvouched: null };
  const begun = await beginTrial(copy, 'client-1');
  const waiting = copy.trials.trial;
  await before(copy);
  const passed = await copy.setup.trial.finish(begun, { state: begun.proof.state, ...came }, null);
  return { ...copy, begun, waiting, passed };
}

test('AC4: the client in use is tried again with its own id, nothing kept on trial while its answer is waited for', async () => {
  const { begun, waiting, provider } = await triedAgain();
  assert.equal(new URL(begun.url).searchParams.get('client_id'), 'client-1');
  assert.deepEqual([waiting, provider.exchanged], [null, [['client-1', 'code-1', 'secret-1']]]);
});

test('AC4: tried again and passed, it stays the one in use, with who passed it now', async () => {
  const { passed, own, trials } = await triedAgain();
  const { id, set, tested } = own.inUse() ?? {};
  assert.deepEqual(
    [passed?.account.name, id, set, trials.trial],
    ['Omar Reed', 'client-1', { by: 'Dana', at: AT }, null],
  );
  assert.deepEqual(tested, { name: 'Omar Reed', email: makeEmail('omar'), at: AT });
});

test('AC4: tried again and failed, it says why and signs people in as before', async () => {
  const { passed, own, setup } = await triedAgain(undefined, { error: 'access_denied' });
  const { state, clientId, failure, inUse } = await setup.view({
    isOnOwnMachine: true,
    isByName: true,
    knows: () => true,
  });
  assert.deepEqual([passed, own.inUse()?.tested?.name], [null, 'Dana Reyes']);
  assert.deepEqual(
    [state, clientId, failure, inUse?.clientId],
    ['failed', 'client-1', { kind: 'cancelled', reason: '', at: AT }, 'client-1'],
  );
});

test('AC4: an answer that comes once another client is on trial, or none is in use, changes nothing', async () => {
  const replaced = await triedAgain(({ trials }) => trials.keep(makeToTry(), 'Dana'));
  const removed = await triedAgain(({ setup }) => setup.remove());
  assert.deepEqual(
    [replaced.passed, replaced.trials.trial?.id, replaced.own.inUse()?.tested?.name, replaced.provider.exchanged],
    [null, 'client-2', 'Dana Reyes', []],
  );
  assert.deepEqual(
    [removed.passed, removed.trials.trial, removed.own.inUse(), removed.provider.exchanged],
    [...[null, null, null], []],
  );
});

test('AC4: a client put on trial while the provider is asked is not told how the one in use did', async () => {
  const { passed, trials, own } = await triedAgain(({ provider, trials: kept }) => {
    provider.meanwhile = () => kept.keep(makeToTry(), 'Dana');
  });
  assert.deepEqual(
    [passed, trials.trial?.id, trials.trial?.failure, own.inUse()?.tested?.name],
    [null, 'client-2', null, 'Dana Reyes'],
  );
});

test('AC4: the same client saved anew and passed while the provider is asked is not told how it did before', async () => {
  const { passed, trials, own } = await triedAgain(({ provider, trials: kept, own: used }) => {
    provider.back = { kind: 'wrongSecret', reason: 'The provided client secret is invalid.' };
    provider.meanwhile = async () => {
      const anew = await kept.keep(makeToTry({ id: 'client-1' }), 'Dana');
      kept.trial = { ...anew, set: { by: 'Dana', at: '2027-01-15T08:00:05Z' } };
      await used.keep(anew.attempt, OMARS);
    };
  });
  assert.deepEqual([passed, trials.trial, own.inUse()?.tested?.name], [null, null, 'Omar Reed']);
});

test('AC4: a client in use whose secret does not open is not tried', async () => {
  const { setup } = await openSettingUp(makeCopyClient({ secret: () => null }));
  assert.equal(await setup.trial.begin(BACK, { id: 'client-1', setAt: AT }), 'none');
});

/** What one of the two browsers brings back from the provider: its code, or that its person cancelled there. */
const [PASSES, CANCELS] = [{ code: 'code-1' }, { error: 'access_denied' }];

/** `client-1` tried by two browsers at once, answered one after the other: who passed each, and the copy after both. */
async function triedByTwo(first: object, second: object) {
  const copy = await openSettingUp(makeCopyClient());
  copy.provider.back = { account: OMARS, unvouched: null };
  const { trial } = copy.setup;
  const begun = [await beginTrial(copy, 'client-1'), await beginTrial(copy, 'client-1')] as const;
  const passed = [
    await trial.finish(begun[0], { state: begun[0].proof.state, ...first }, null),
    await trial.finish(begun[1], { state: begun[1].proof.state, ...second }, null),
  ];
  return { ...copy, passed: passed.map((one) => one?.account.name ?? null) };
}

test('AC4: tried by two at once, one who passes counts whether the other cancelled before them or passed too', async () => {
  const [cancelled, both] = [await triedByTwo(CANCELS, PASSES), await triedByTwo(PASSES, PASSES)];
  assert.deepEqual(
    [cancelled.passed, both.passed],
    [
      [null, 'Omar Reed'],
      ['Omar Reed', 'Omar Reed'],
    ],
  );
  assert.deepEqual(
    [cancelled, both].map(({ own, trials }) => [own.inUse()?.tested?.name, trials.trial]),
    [
      ['Omar Reed', null],
      ['Omar Reed', null],
    ],
  );
});

test('AC4: tried by two at once, the one who cancels after the other passed is told so, and people sign in as before', async () => {
  const { passed, own, trials } = await triedByTwo(PASSES, CANCELS);
  assert.deepEqual(
    [passed, own.inUse()?.tested?.name, trials.trial?.id, trials.trial?.failure],
    [['Omar Reed', null], 'Omar Reed', 'client-1', { kind: 'cancelled', reason: '', at: AT }],
  );
});

test('AC4: begun after a failed test of the client in use, a pass counts though another passed meanwhile', async () => {
  const copy = await openSettingUp(makeCopyClient());
  copy.provider.back = { account: OMARS, unvouched: null };
  const cancelled = await beginTrial(copy, 'client-1');
  await copy.setup.trial.finish(cancelled, { state: cancelled.proof.state, ...CANCELS }, null);
  const [first, second] = [await beginTrial(copy, 'client-1'), await beginTrial(copy, 'client-1')];
  await copy.setup.trial.finish(first, { state: first.proof.state, ...PASSES }, null);
  copy.provider.back = { account: makePassing(), unvouched: null };
  const passed = await copy.setup.trial.finish(second, { state: second.proof.state, ...PASSES }, null);
  assert.deepEqual(
    [passed?.account.name, copy.own.inUse()?.tested?.name, copy.trials.trial],
    ['Dana Reyes', 'Dana Reyes', null],
  );
});

test('AC4: a pass of the client in use says which company it lets in now only when that is another one', async () => {
  const same = await triedAgain();
  const moved = await triedAgain(({ provider }) => {
    provider.back = { account: { ...OMARS, domain: 'lumen.example' }, unvouched: null };
  });
  assert.deepEqual(
    [same.passed, moved.passed].map((pass) => [pass?.isAnother, pass?.movedTo]),
    [
      [false, null],
      [false, 'lumen.example'],
    ],
  );
});
