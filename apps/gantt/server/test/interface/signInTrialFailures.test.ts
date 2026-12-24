// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The trial of the copy's own Google client over HTTP when it comes to nothing: one that fails, one that may not end where
 * it asks, an answer that is not its own and one that cannot begin, each leaving the client in use as it was.
 *
 * @remarks
 * Ola's copy, her browser and her trials are `test/signInTrials.ts`'s.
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
import { backWith, begun, keptIn, OLAS, openOlas, PAGE, SAVE, standing, tried, type Olas } from '../signInTrials.ts';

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
  test(`a trial ${how} ends on its page with nothing added, says why there, and leaves the sign-in as it was`, async () => {
    const { browser, provider, own, sessions, memory } = await openOlas(makeCopyClient());
    provider.back = back;
    sessions.accounts.set(makeEmail(), 'sub-dana');
    const [held, lines] = [own.identities(), memory.store.log.length];
    const ended = await tried(browser, came);
    assert.deepEqual([ended.status, ended.to], [302, PAGE]);
    assert.deepEqual(await standing(browser, 'state', 'clientId', 'failure', 'inUse'), [
      ...['failed', 'client-2', failure],
      { clientId: 'client-1', audience: 'company' },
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
    const { query } = await begun(browser, page);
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
  assert.equal(ended.to, '/?signIn=The%20sign-in%20expired%3B%20start%20it%20again');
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
  assert.deepEqual([answer.status, ended.to], [302, '/?signIn=The%20sign-in%20expired%3B%20start%20it%20again']);
});

test('an answer that comes once its client was dropped, or saved again, changes nothing', async () => {
  const olas = await openOlas(makeCopyClient());
  const { query } = await begun(olas.browser);
  await olas.browser.ask(`${HOME}/api/copy/sign-in`, { method: 'PUT', body: SAVE });
  const replaced = await olas.browser.ask(backWith(query));
  await assertUntouched(olas);
  const again = await begun(olas.browser);
  await olas.browser.ask(`${HOME}/api/copy/sign-in/trial`, { method: 'DELETE' });
  const dropped = await olas.browser.ask(backWith(again.query));
  assert.deepEqual([replaced.to, dropped.to, await standing(olas.browser, 'state')], [PAGE, PAGE, ['on']]);
});

test('nothing on trial, or a client whose secret does not open, begins no trial', async () => {
  const { browser, trials } = await openOlas();
  if (trials.trial !== null) trials.trial = { ...trials.trial, secret: () => null };
  const closed = await browser.ask(`${HOME}/auth/trial`);
  await trials.drop();
  const none = await browser.ask(`${HOME}/auth/trial`);
  const refused = { error: 'There is no client to try: save its id and its secret first' };
  assert.deepEqual([closed.status, closed.body, none.status, none.body], [409, refused, 409, refused]);
});

test('a trial begun from no page of Settings ends on the start', async () => {
  const { browser } = await openOlas();
  const { to } = await browser.ask(`${HOME}/auth/trial`);
  const ended = await browser.ask(backWith(new URL(to ?? HOME).searchParams, { error: 'access_denied' }));
  assert.deepEqual([ended.status, ended.to, await standing(browser, 'state')], [302, '/', ['failed']]);
});

test('an answer that names no sign-in changes nothing and ends on the page of the browser’s trial', async () => {
  const olas = await openOlas(makeCopyClient());
  await begun(olas.browser);
  assert.equal((await olas.browser.ask(`${HOME}/auth/back?code=code-1`)).to, PAGE);
  await assertUntouched(olas);
});
