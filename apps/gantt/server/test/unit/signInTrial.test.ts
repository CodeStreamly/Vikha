// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The trial of a client the copy is to sign its people in with: a real sign-in at the provider, after which the client
 * is the one in use, or stays on trial with why it failed, the one in use as it was.
 *
 * @remarks
 * `client-1` is in use for Acme's accounts, `client-2` on trial; Dana of Acme comes back from the provider unless a test
 * says who does. The trial begins and ends at `https://vikha.local`.
 */
import assert from 'node:assert/strict';
import type { TrialFailure } from '@vikha/domain';
import { test } from 'vitest';
import type { TrialPass } from '../../src/application/signInTrial.ts';
import { UnprovenAnswerError } from '../../src/application/signInTrialPorts.ts';
import { StoppedMoment } from '../access.ts';
import { makeEmail } from '../factories.ts';
import { makeCopyClient, makeReturns } from '../ownSignIn.ts';
import { AT, BACK, beginTrial, makePassing, makeToTry, openSettingUp, type SettingUp } from '../signInClients.ts';

/** Lee of Lumen Works, back from the provider with an address it vouches for. */
const LUMENS = { account: makePassing({ email: makeEmail('lee'), domain: 'lumen.example' }), unvouched: null };

/** What differs in a trial: what the provider sends back, who runs it, what happens before the answer is finished. */
interface Trying {
  readonly came?: Readonly<Record<string, string>>;
  readonly as?: string | null;
  readonly audience?: 'company' | 'anyone';
  readonly before?: (copy: SettingUp) => unknown;
}

/** A trial run from its start to its end: the copy after it, and the account it says passed. */
async function tried({ came = { code: 'code-1' }, as = null, audience = 'company', before }: Trying = {}): Promise<
  SettingUp & { readonly passed: TrialPass | null }
> {
  const copy = await openSettingUp(makeCopyClient());
  await copy.trials.keep(makeToTry({ audience }), 'Dana');
  const begun = await beginTrial(copy);
  await before?.(copy);
  const passed = await copy.setup.trial.finish(begun, { state: begun.proof.state, ...came }, as);
  return { ...copy, passed };
}

/** Asserts that the trial failed so and `client-1` is in use as it was. */
function assertFailed(after: Awaited<ReturnType<typeof tried>>, failure: TrialFailure): void {
  assert.deepEqual(
    [after.passed, after.trials.trial?.failure, after.trials.trial?.id, after.own.inUse()?.id],
    [null, { ...failure, at: AT }, 'client-2', 'client-1'],
  );
}

/** Asserts that nothing came of the answer: no failure kept, `client-1` in use as it was. */
function assertNothing(after: Awaited<ReturnType<typeof tried>>): void {
  assert.deepEqual(
    [after.passed, after.trials.trial?.failure ?? null, after.own.inUse()?.id],
    [null, null, 'client-1'],
  );
}

test('a trial begins at the provider with the client on trial, a state that leads back here, a challenge and a nonce', async () => {
  const { setup, trials } = await openSettingUp(makeCopyClient());
  await trials.keep(makeToTry(), 'Dana');
  const { url, attempt, proof } = await beginTrial({ setup });
  const { origin, searchParams } = new URL(url);
  assert.deepEqual(
    [origin, Object.fromEntries(searchParams), attempt],
    [
      'https://provider.example',
      { client_id: 'client-2', challenge: 'secret-1', state: proof.state, nonce: 'secret-3' },
      'attempt-1',
    ],
  );
  assert.deepEqual(
    [proof.verifier, setup.trial.belongsAt(proof.state), setup.trial.belongsAt(undefined)],
    ['secret-1', BACK, null],
  );
});

test('no trial begins with no client kept, nor with one whose secret does not open; a failed one is tried again', async () => {
  const { setup, trials } = await openSettingUp();
  const seen = { id: 'client-2', setAt: AT };
  const none = await setup.trial.begin(BACK, seen);
  const kept = await trials.keep(makeToTry(), 'Dana');
  await trials.fail(kept.attempt, { kind: 'cancelled', reason: '' });
  const { attempt } = await beginTrial({ setup });
  trials.trial = { ...kept, secret: () => null };
  assert.deepEqual([none, attempt, await setup.trial.begin(BACK, seen)], ['none', 'attempt-1', 'none']);
});

test('no trial begins of another client than the one seen, nor of the same one saved again since', async () => {
  const { setup, trials } = await openSettingUp(makeCopyClient());
  const seenInUse = { id: 'client-1', setAt: AT };
  const inUse = await setup.trial.begin(BACK, { ...seenInUse, setAt: '2027-01-15T07:59:59Z' });
  await trials.keep(makeToTry(), 'Omar');
  const another = await setup.trial.begin(BACK, seenInUse);
  const older = await setup.trial.begin(BACK, { id: 'client-2', setAt: '2027-01-15T07:59:59Z' });
  assert.deepEqual([inUse, another, older], ['another', 'another', 'another']);
});

test('a client whose trial passes is the one in use from then on, with who passed it, and none is on trial', async () => {
  const { passed, provider, own, trials } = await tried();
  const { id, audience, tested } = own.inUse() ?? {};
  assert.deepEqual(
    [passed?.account, provider.exchanged, trials.trial],
    [makePassing(), [['client-2', 'code-1', 'secret-1']], null],
  );
  assert.deepEqual(
    [id, audience, tested],
    ['client-2', { kind: 'company', domain: 'acme.example' }, { name: 'Dana Reyes', email: makeEmail(), at: AT }],
  );
});

test('a pass of the client in use, saved again since, says that another came into use', async () => {
  const copy = await openSettingUp(makeCopyClient({ set: { by: 'Dana', at: '2027-01-14T08:00:00Z' } }));
  await copy.trials.keep(makeToTry({ id: 'client-1' }), 'Omar');
  const begun = await beginTrial(copy, 'client-1');
  const passed = await copy.setup.trial.finish(begun, { state: begun.proof.state, code: 'code-1' }, null);
  assert.equal(passed?.isAnother, true);
});

test('a pass says that another client came into use, the first one too, and the company sign-in moved to', async () => {
  const first = await openSettingUp();
  await first.trials.keep(makeToTry(), 'Dana');
  const begun = await beginTrial(first);
  const passes = [
    await first.setup.trial.finish(begun, { state: begun.proof.state, code: 'code-1' }, null),
    (await tried()).passed,
    (await tried({ before: ({ provider }) => (provider.back = LUMENS) })).passed,
    (await tried({ audience: 'anyone', before: ({ provider }) => (provider.back = LUMENS) })).passed,
  ];
  assert.deepEqual(
    passes.map((pass) => [pass?.isAnother, pass?.movedTo]),
    [
      [true, null],
      [true, null],
      [true, 'lumen.example'],
      [true, null],
    ],
  );
});

test('a person signed in with an account passes with that same account, whatever its case', async () => {
  const { passed } = await tried({ as: makeEmail().toUpperCase() });
  assert.equal(passed?.account.email, makeEmail());
});

test('a client for anyone is passed by an account of no company', async () => {
  const account = makePassing({ domain: null });
  const { own } = await tried({
    audience: 'anyone',
    before: ({ provider }) => (provider.back = { account, unvouched: null }),
  });
  assert.deepEqual(own.inUse()?.audience, { kind: 'anyone' });
});

test('a trial cancelled at the provider says so, and the provider is asked nothing', async () => {
  const after = await tried({ came: { error: 'access_denied' } });
  assertFailed(after, { kind: 'cancelled', reason: '' });
  assert.deepEqual(after.provider.exchanged, []);
});

test('a client refused at the exchange keeps the provider’s own word on it', async () => {
  const refused = { kind: 'wrongSecret', reason: 'The provided client secret is invalid.' } as const;
  assertFailed(await tried({ before: ({ provider }) => (provider.back = refused) }), refused);
});

test('a client for a company is not passed by an account of none, vouched for or not', async () => {
  const account = makePassing({ email: makeEmail('omar'), domain: null });
  const reason = "The account is of no company; sign in with a company's account, or let any account in";
  const triedAs = (unvouched: string | null): ReturnType<typeof tried> =>
    tried({ before: ({ provider }) => (provider.back = { account, unvouched }) });
  assertFailed(await triedAs(null), { kind: 'otherCompany', reason });
  assertFailed(await triedAs('Nobody vouches for it'), { kind: 'otherCompany', reason });
});

test('an account whose address nobody vouches for does not pass, with why', async () => {
  const back = { account: makePassing(), unvouched: 'Nobody vouches for it' };
  const after = await tried({ as: makeEmail('omar'), before: ({ provider }) => (provider.back = back) });
  assertFailed(after, { kind: 'unaccepted', reason: 'Nobody vouches for it' });
});

test('a person signed in with an account does not pass with another', async () => {
  const reason = 'Sign in with the account you are signed in to Vikha with';
  assertFailed(await tried({ as: makeEmail('omar') }), { kind: 'otherAccount', reason });
});

test('any other error of the provider keeps its sentence, else its code; an answer with neither keeps none', async () => {
  const said = await tried({ came: { error: 'server_error', description: 'Try again later' } });
  assertFailed(said, { kind: 'failed', reason: 'Try again later' });
  assertFailed(await tried({ came: { error: 'server_error' } }), { kind: 'failed', reason: 'server_error' });
  assertFailed(await tried({ came: {} }), { kind: 'failed', reason: '' });
});

test('an answer that brings an error beside a code fails with the error, and the code is not exchanged', async () => {
  const after = await tried({ came: { error: 'server_error', code: 'code-1' } });
  assertFailed(after, { kind: 'failed', reason: 'server_error' });
  assert.deepEqual(after.provider.exchanged, []);
});

test('a provider that could not be asked fails the trial with no sentence, and is reported', async () => {
  const away = new Error('the network is away');
  const after = await tried({ before: ({ provider }) => (provider.failure = away) });
  assertFailed(after, { kind: 'failed', reason: '' });
  assert.deepEqual(after.reports.reports, [[away, { source: 'sign-in trial' }]]);
});

test('an answer not proven to be to this trial changes nothing, and is reported', async () => {
  const unproven = new UnprovenAnswerError('the nonce is another');
  const after = await tried({ before: ({ provider }) => (provider.failure = unproven) });
  assertNothing(after);
  assert.deepEqual(after.reports.reports, [[unproven, { source: 'sign-in trial' }]]);
});

test('an answer with another state than the browser keeps changes nothing, and the provider is asked nothing', async () => {
  const after = await tried({ came: { code: 'code-1', state: 'another' } });
  const cancelled = await tried({ came: { error: 'access_denied', state: 'another' } });
  assertNothing(after);
  assertNothing(cancelled);
  assert.deepEqual(after.provider.exchanged, []);
});

test('an answer to another trial of the same client than the browser keeps changes nothing', async () => {
  const { setup, trials, own, provider } = await openSettingUp(makeCopyClient());
  await trials.keep(makeToTry(), 'Dana');
  const [first, second] = [await beginTrial({ setup }), await beginTrial({ setup })];
  const { state } = first.proof;
  const passed = await setup.trial.finish(second, { state, code: 'code-1' }, null);
  assert.deepEqual([setup.trial.belongsAt(state), state === second.proof.state], [BACK, false]);
  assert.deepEqual([passed, provider.exchanged, own.inUse()?.id], [null, [], 'client-1']);
});

test('an answer that comes later than ten minutes after its trial began changes nothing', async () => {
  const moment = new StoppedMoment();
  const { setup, trials, own, provider } = await openSettingUp(makeCopyClient(), makeReturns(moment));
  await trials.keep(makeToTry(), 'Dana');
  const begun = await beginTrial({ setup });
  moment.at += 601;
  const passed = await setup.trial.finish(begun, { state: begun.proof.state, code: 'code-1' }, null);
  assert.deepEqual([passed, provider.exchanged, own.inUse()?.id], [null, [], 'client-1']);
  assert.equal(begun.attempt, trials.trial?.attempt);
});

test('an answer that comes after its client was dropped, or saved again, changes nothing', async () => {
  const dropped = await tried({ before: ({ setup }) => setup.drop() });
  const replaced = await tried({ before: ({ trials }) => trials.keep(makeToTry(), 'Omar') });
  assertNothing(dropped);
  assertNothing(replaced);
  assert.deepEqual([dropped.provider.exchanged, replaced.provider.exchanged], [[], []]);
  assert.equal(replaced.trials.trial?.attempt, 'attempt-2');
});

test('a passed client that is no longer the one on trial when it is to be taken into use passes nobody', async () => {
  const after = await tried({ before: ({ own }) => Object.assign(own, { keep: () => Promise.resolve(null) }) });
  assertNothing(after);
});

test('a client saved again while the provider is asked is neither taken into use nor told how the one before it failed', async () => {
  const saveAgain = ({ provider, trials }: SettingUp): void => {
    provider.meanwhile = () => trials.keep(makeToTry(), 'Omar');
  };
  assertNothing(await tried({ before: saveAgain }));
  assertNothing(await tried({ before: saveAgain, as: makeEmail('omar') }));
});
