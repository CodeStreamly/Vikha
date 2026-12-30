// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The trial of the copy's own Google client over HTTP when it comes to nothing: one that fails, one that may not end where
 * it asks, an answer that is not its own and one that cannot begin, each leaving the client in use as it was.
 *
 * @remarks
 * Ola's copy, her browser and her trials are `test/signInTrials.ts`'s. Dana tried the client in use there, so to Ola it
 * is one not tried.
 */
import assert from 'node:assert/strict';
import type { TrialFailure } from '@vikha/domain';
import { test } from 'vitest';
import type { CameBack } from '../../src/application/signInTrialPorts.ts';
import { nameEmail } from '../../src/domain/enteredNames.ts';
import { NO_BEGUN } from '../../src/interface/begunSignIn.ts';
import { makeEmail } from '../factories.ts';
import { enterAt, HOME, HostBrowser } from '../hostBrowser.ts';
import { makeCopyClient, stopTheClock } from '../ownSignIn.ts';
import { AT, makeSigningIn } from '../signInClients.ts';
import {
  backWith,
  begun,
  keptIn,
  OLAS,
  openOlas,
  PAGE,
  SAVE,
  standing,
  trialOf,
  tried,
  type Olas,
} from '../signInTrials.ts';

stopTheClock();

/** What the provider does in each trial that fails: who comes back or how it fails there, and what the browser brings. */
const FAILURES: readonly [string, CameBack | TrialFailure, Readonly<Record<string, string>>, TrialFailure][] = [
  [
    'cancelled there',
    { account: OLAS, unvouched: null },
    { error: 'access_denied' },
    { kind: 'cancelled', reason: '' },
  ],
  [
    'with a wrong secret',
    { kind: 'wrongSecret', reason: 'The provided client secret is invalid.' },
    { code: 'code-1' },
    { kind: 'wrongSecret', reason: 'The provided client secret is invalid.' },
  ],
  [
    'by an account nobody vouches for',
    { account: OLAS, unvouched: 'Nobody vouches for it' },
    { code: 'code-1' },
    { kind: 'unaccepted', reason: 'Nobody vouches for it' },
  ],
  [
    'with an error of the provider',
    { account: OLAS, unvouched: null },
    { error: 'server_error', error_description: 'Try again later' },
    { kind: 'failed', reason: 'Try again later' },
  ],
];

for (const [how, back, came, failure] of FAILURES) {
  test(`#430 AC4: a trial ${how} ends on its page with nothing added, says why there, and leaves the sign-in as it was`, async () => {
    const { browser, provider, own, sessions, memory } = await openOlas(makeCopyClient());
    provider.back = back;
    sessions.accounts.set(makeEmail(), 'sub-dana');
    const [held, lines] = [own.identities(), memory.store.log.length];
    const ended = await tried(browser, came);
    assert.deepEqual([ended.status, ended.to], [302, PAGE]);
    assert.deepEqual(await standing(browser, 'state', 'clientId', 'failure', 'inUse'), [
      ...['failed', 'client-2', { ...failure, at: AT }],
      makeSigningIn(),
    ]);
    assert.deepEqual([own.identities() === held, memory.store.log.length - lines], [true, 0]);
    assert.equal(memory.store.kept?.settings.ownerAccount, undefined);
  });
}

test('a trial ends on the start when it names a page of another site, or none a sign-in may end on', async () => {
  const { browser } = await openOlas();
  const ends: (string | null)[] = [];
  const kept: boolean[] = [];
  for (const page of ['https://evil.example/', '/api/plan', '//evil.example/#/settings']) {
    const { query } = await begun(browser, trialOf('client-2', page));
    kept.push(keptIn(browser).includes('"page"'));
    ends.push((await browser.ask(backWith(query, { error: 'access_denied' }))).to);
  }
  assert.deepEqual(
    [ends, kept],
    [
      ['/', '/', '/'],
      [false, false, false],
    ],
  );
});

/** What came of an answer that is nobody's: the trial still on, untouched, the client in use as it was. */
async function assertUntouched({ browser, provider, own }: Olas): Promise<void> {
  assert.deepEqual(
    [await standing(browser, 'state', 'failure'), provider.exchanged, own.inUse()?.id],
    [['saved', null], [], 'client-1'],
  );
}

test('an answer brought by a browser that did not begin the trial, one entered by the same name too, changes nothing', async () => {
  const olas = await openOlas(makeCopyClient());
  const { query } = await begun(olas.browser);
  const other = new HostBrowser(olas.app);
  await enterAt(other, HOME);
  const ended = await other.ask(backWith(query));
  assert.equal(ended.to, '/?signIn=The%20sign-in%20expired%3B%20start%20it%20again&signInWhy=expired');
  await assertUntouched(olas);
});

test('an answer to another sign-in than the browser’s trial, or to none, changes nothing and ends on its page', async () => {
  const olas = await openOlas(makeCopyClient());
  const first = await begun(olas.browser);
  await begun(olas.browser);
  const other = await olas.browser.ask(backWith(first.query));
  await begun(olas.browser);
  const none = await olas.browser.ask(`${HOME}/auth/back?code=code-1&state=made-up`);
  assert.deepEqual([other.to, none.to], [PAGE, PAGE]);
  await assertUntouched(olas);
});

test('a trial is finished only by the person who began it: another one entered since in the same browser is not', async () => {
  const olas = await openOlas(makeCopyClient());
  const { query } = await begun(olas.browser);
  const omars = new HostBrowser(olas.app);
  await enterAt(omars, HOME, 'Omar');
  omars.keep('vikha.local', olas.browser.set.slice(-1));
  assert.equal((await omars.ask(backWith(query))).to, PAGE);
  await assertUntouched(olas);
});

test('a trial answered in a browser that names nobody any more ends on its page, forgotten there, and changes nothing', async () => {
  const olas = await openOlas(makeCopyClient());
  const { query } = await begun(olas.browser);
  const nobodys = new HostBrowser(olas.app);
  nobodys.keep('vikha.local', olas.browser.set.slice(-1));
  const ended = await nobodys.ask(backWith(query));
  assert.deepEqual([ended.status, ended.to, nobodys.set], [302, PAGE, [NO_BEGUN]]);
  await assertUntouched(olas);
});

test('a trial begun while its workspace is being deleted is none: its answer finds no sign-in begun', async () => {
  const { app, browser, memory, trials } = await openOlas(makeCopyClient());
  const kept = trials.kept.bind(trials);
  trials.kept = async () => {
    await memory.copy.remove({ by: { email: nameEmail('Ola') }, name: 'Acme' });
    return kept();
  };
  const { answer, query } = await begun(browser);
  trials.kept = kept;
  const began = new HostBrowser(app);
  began.keep('vikha.local', browser.set.slice(-1));
  const ended = await began.ask(backWith(query));
  assert.deepEqual(
    [answer.status, ended.to],
    [302, '/?signIn=The%20sign-in%20expired%3B%20start%20it%20again&signInWhy=expired'],
  );
});

test.each(['while the provider is asked who came', 'while its pass is about to be written'])(
  'a trial whose workspace is deleted %s ends on its page, and its pass is written nowhere',
  async (when) => {
    const { browser, memory, provider, own } = await openOlas(makeCopyClient());
    const [{ copy, store }, written] = [memory, memory.store.log.length];
    const [read, keep] = [copy.nameRead.bind(copy), own.keep.bind(own)];
    const remove = (): Promise<unknown> => copy.remove({ by: { email: nameEmail('Ola') }, name: 'Acme' });
    const { query } = await begun(browser);
    if (when.includes('provider')) provider.meanwhile = remove;
    else
      own.keep = (...passed) => {
        copy.nameRead = () => remove().then(read);
        return keep(...passed);
      };
    const ended = await browser.ask(backWith(query));
    assert.deepEqual([ended.status, ended.to, copy.isEmpty(), store.log.length], [302, PAGE, true, written]);
  },
);

test('an answer that comes once its client was dropped, or saved again, changes nothing', async () => {
  const olas = await openOlas(makeCopyClient());
  const { query } = await begun(olas.browser);
  await olas.browser.ask(`${HOME}/api/copy/sign-in`, { method: 'PUT', body: SAVE });
  const replaced = await olas.browser.ask(backWith(query));
  await assertUntouched(olas);
  const again = await begun(olas.browser);
  await olas.browser.ask(`${HOME}/api/copy/sign-in/trial`, { method: 'DELETE' });
  const dropped = await olas.browser.ask(backWith(again.query));
  assert.deepEqual([replaced.to, dropped.to, await standing(olas.browser, 'state')], [PAGE, PAGE, ['saved']]);
});

test('no client kept, or one whose secret does not open, begins no trial: the browser ends where it was, told so', async () => {
  const { browser, trials } = await openOlas();
  if (trials.trial !== null) trials.trial = { ...trials.trial, secret: () => null };
  const cookies = browser.set.length;
  const { answer: closed } = await begun(browser);
  await trials.drop();
  const { answer: none } = await begun(browser);
  const told =
    '/?signIn=There%20is%20no%20client%20to%20try%3A%20save%20its%20id%20and%20its%20secret%20first&signInWhy=trial#/settings?tab=sign-in';
  assert.deepEqual([closed.status, closed.to, none.status, none.to], [302, told, 302, told]);
  assert.equal(browser.set.length, cookies);
});

test('a trial of another client than the one the page shows, or of one it does not name, begins none and says so there', async () => {
  const olas = await openOlas(makeCopyClient());
  const [another, unnamed] = [await begun(olas.browser, trialOf('client-1')), await begun(olas.browser, '/auth/trial')];
  const told = 'What%20is%20saved%20here%20changed%20meanwhile%3A%20look%20at%20it%2C%20then%20test%20again';
  assert.deepEqual(
    [another.answer.to, unnamed.answer.to],
    [`/?signIn=${told}&signInWhy=trial#/settings?tab=sign-in`, `/?signIn=${told}&signInWhy=trial`],
  );
  await assertUntouched(olas);
});

test('an answer that comes to a browser that keeps no begun sign-in ends on the start with why, while no client is in use', async () => {
  const { browser } = await openOlas();
  const { query } = await begun(browser);
  await browser.ask(backWith(query, { error: 'access_denied' }));
  const second = await browser.ask(backWith(query));
  const madeUp = await browser.ask(`${HOME}/auth/back?code=code-1&state=made-up`);
  const told = '/?signIn=The%20sign-in%20expired%3B%20start%20it%20again&signInWhy=expired';
  assert.deepEqual([second.status, second.to, madeUp.status, madeUp.to], [302, told, 302, told]);
  assert.deepEqual(await standing(browser, 'state'), ['failed']);
});

test('#430 AC4, AC5: the client in use tried again is as it was until the browser is back with an answer', async () => {
  const { browser, trials } = await openOlas(makeCopyClient());
  await trials.drop();
  const settings = '/#/portfolio?setup=workspace:sso';
  const { query } = await begun(browser, trialOf('client-1', settings));
  const left = await standing(browser, 'state', 'failure');
  const ended = await browser.ask(backWith(query, { error: 'access_denied' }));
  assert.deepEqual([query.get('client_id'), left, ended.to], ['client-1', ['saved', null], settings]);
  assert.deepEqual(await standing(browser, 'state', 'clientId', 'failure', 'inUse'), [
    ...['failed', 'client-1', { kind: 'cancelled', reason: '', at: AT }],
    makeSigningIn({ isOnTrial: true }),
  ]);
});

test('a trial begun from no page of Settings ends on the start', async () => {
  const { browser } = await openOlas();
  const { query } = await begun(browser, `/auth/trial?client=client-2&set=${AT}`);
  const ended = await browser.ask(backWith(query, { error: 'access_denied' }));
  assert.deepEqual([ended.status, ended.to, await standing(browser, 'state')], [302, '/', ['failed']]);
});

test('an answer that names no sign-in changes nothing and ends on the page of the browser’s trial', async () => {
  const olas = await openOlas(makeCopyClient());
  await begun(olas.browser);
  assert.equal((await olas.browser.ask(`${HOME}/auth/back?code=code-1`)).to, PAGE);
  await assertUntouched(olas);
});
