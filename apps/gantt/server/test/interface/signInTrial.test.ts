// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The trial of the copy's own Google client over HTTP, from Settings to the provider and back, when it passes: who begins
 * and finishes it, where the browser ends and what a pass changes.
 *
 * @remarks
 * Ola's copy, her browser and her trials are `test/signInTrials.ts`'s. A trial that comes to nothing is in
 * `signInTrialFailures.test.ts`, who may run one in `signInTrialRights.test.ts`.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { nameEmail } from '../../src/domain/enteredNames.ts';
import { NO_BEGUN } from '../../src/interface/begunSignIn.ts';
import { makeEmail } from '../factories.ts';
import { HOME, HostBrowser, said } from '../hostBrowser.ts';
import { makeCopyClient, stopTheClock } from '../ownSignIn.ts';
import { AT, makePassing } from '../signInClients.ts';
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

test('a trial goes to the provider with the client on trial, the proof kept in the browser and the secret nowhere', async () => {
  const { browser, own } = await openOlas(makeCopyClient());
  const { answer, query } = await begun(browser);
  assert.deepEqual(
    [answer.status, query.get('client_id'), own.inUse()?.id, keptIn(browser).includes('"trial"')],
    [302, 'client-2', 'client-1', true],
  );
  assert.equal(`${answer.to ?? ''} ${keptIn(browser)}`.includes('client-secret'), false);
});

test('a trial that passes turns the sign-in on from the next request, says who passed, and begins no session', async () => {
  const { browser, sessions, trials } = await openOlas();
  const before = await browser.ask(`${HOME}/auth/start/google`);
  const ended = await tried(browser);
  const started = await browser.ask(`${HOME}/auth/start/google`);
  const passed = { name: OLAS.name, email: OLAS.email, domain: null, at: AT };
  assert.deepEqual([before.status, ended.status, ended.to, started.status], [404, 302, PAGE, 302]);
  assert.deepEqual(
    [await standing(browser, 'state', 'tested', 'failure'), trials.trial, sessions.begun],
    [['on', passed, null], null, 0],
  );
});

test('a trial is finished with the code the provider gave and the proof the browser kept, which goes from it then', async () => {
  const { browser, provider } = await openOlas();
  const { query } = await begun(browser);
  const kept = keptIn(browser);
  const before = browser.set.length;
  await browser.ask(backWith(query));
  const [[client, code, verifier] = []] = provider.exchanged;
  assert.deepEqual([provider.exchanged.length, client, code], [1, 'client-2', 'code-1']);
  assert.equal(kept.includes(`"verifier":"${verifier ?? ''}"`), true);
  assert.deepEqual(browser.set.slice(before), [NO_BEGUN]);
});

test('the provider answers at the registered address, which sends the answer on to where the trial began', async () => {
  const { browser } = await openOlas();
  const { query } = await begun(browser);
  const registered = backWith(query).replace(HOME, 'http://127.0.0.1:63300');
  const sentOn = await browser.ask(registered);
  const states = [await standing(browser, 'state')];
  const ended = await browser.ask(sentOn.to ?? '');
  assert.deepEqual([sentOn.to, ended.to], [backWith(query), PAGE]);
  assert.deepEqual([...states, await standing(browser, 'state')], [['saved'], ['on']]);
});

test('the account that passed comes into the same workspace as its owner, and the name still does', async () => {
  const { browser, app, memory } = await openOlas();
  await tried(browser);
  const other = new HostBrowser(app);
  const start = await other.ask(`${HOME}/auth/start/google`);
  const came = await other.ask(backWith(new URL(start.to ?? HOME).searchParams));
  const sessions = await Promise.all([other, browser].map((one) => one.ask(`${HOME}/api/session`)));
  const roles = await Promise.all([other, browser].map((one) => one.ask(`${HOME}/api/copy/sign-in`)));
  assert.deepEqual([came.to, memory.store.beside.length], ['/', 0]);
  assert.deepEqual(
    sessions.map((session) => said(session).person?.name),
    [OLAS.name, 'Ola'],
  );
  assert.deepEqual(
    roles.map(({ status }) => status),
    [200, 200],
  );
});

test('a pass is one line in the history of the workspace it began from, with the owner’s account kept there', async () => {
  const { browser, memory } = await openOlas();
  const lines = memory.store.log.length;
  await tried(browser);
  const { owner, ownerAccount } = memory.store.kept?.settings ?? {};
  assert.deepEqual(memory.store.log.slice(lines), [
    { by: nameEmail('Ola'), comment: '', summary: 'Google sign-in: switched on' },
  ]);
  assert.deepEqual([owner, ownerAccount], [nameEmail('Ola'), OLAS.email]);
});

/** The lines the history gained, and the owner's account kept, once the client in use is tried again and passes. */
async function passedAgain(
  { browser, memory, provider }: Olas,
  account = OLAS,
): Promise<[string[], string | undefined]> {
  const lines = memory.store.log.length;
  provider.back = { account, unvouched: null };
  const { query } = await begun(browser, trialOf('client-1'));
  await browser.ask(backWith(query));
  const said = memory.store.log.slice(lines).map(({ summary }) => summary);
  return [said, memory.store.kept?.settings.ownerAccount];
}

test('a pass that changes nothing of the client in use is no line, but for the owner’s account it is kept with first', async () => {
  const olas = await openOlas(makeCopyClient({ audience: { kind: 'anyone' } }));
  await olas.trials.drop();
  const passes = [await passedAgain(olas), await passedAgain(olas), await passedAgain(olas, makePassing())];
  const linked = "Google sign-in: the owner's account is the one that passed the test";
  assert.deepEqual(passes, [
    [[linked], OLAS.email],
    [[], OLAS.email],
    [[linked], makePassing().email],
  ]);
});

test('AC6: a pass that changes nothing else drops the name given back to the workspace, though another process gave it', async () => {
  const olas = await openOlas(makeCopyClient({ audience: { kind: 'anyone' } }));
  await olas.trials.drop();
  await passedAgain(olas);
  const { store } = olas.memory;
  assert.ok(store.kept);
  store.kept = { ...store.kept, settings: { ...store.kept.settings, ownerName: nameEmail('Priya') } };
  const [first, second] = [await passedAgain(olas), await passedAgain(olas)];
  assert.deepEqual([first[0].length, second[0], store.kept.settings.ownerName], [1, [], undefined]);
});

test('a pass that moves the sign-in to another company names it, of the same client and of another', async () => {
  const lees = makePassing({ name: 'Lee Park', email: makeEmail('lee'), domain: 'lumen.example' });
  const olas = await openOlas(makeCopyClient());
  await olas.trials.drop();
  const [same] = await passedAgain(olas, lees);
  await olas.browser.ask(`${HOME}/api/copy/sign-in`, { method: 'PUT', body: { ...SAVE, audience: 'company' } });
  olas.provider.back = { account: makePassing(), unvouched: null };
  await tried(olas.browser);
  assert.deepEqual(
    [same, olas.memory.store.log.at(-1)?.summary],
    [
      ['Google sign-in: now for the accounts of lumen.example'],
      'Google sign-in: switched on, now for the accounts of acme.example',
    ],
  );
});

test('the client removed later leaves the owner’s account where it is', async () => {
  const { browser, memory } = await openOlas();
  await tried(browser);
  await browser.ask(`${HOME}/api/copy/sign-in`, { method: 'DELETE' });
  assert.deepEqual(
    [await standing(browser, 'state'), memory.store.kept?.settings.ownerAccount],
    [['none'], OLAS.email],
  );
});

test('the workspace’s settings as read, and its export, name the owner’s account no more than the owner', async () => {
  const { browser } = await openOlas();
  await tried(browser);
  const read = await Promise.all(['workspace', 'export'].map((what) => browser.ask(`${HOME}/api/${what}`)));
  const texts = read.map(({ status, body }) => [status, JSON.stringify(body)] as const);
  const named = texts.map(([status, text]) => [status, text.includes(OLAS.email), text.includes(nameEmail('Ola'))]);
  assert.deepEqual(named, [
    [200, false, false],
    [200, false, false],
  ]);
});

test('an account the team names already becomes the owner’s account all the same, and comes in as the owner', async () => {
  const { browser, app, memory, provider, signs } = await openOlas();
  const account = makePassing();
  provider.back = { account, unvouched: null };
  signs.claims = { sub: 'sub-dana', name: account.name, email: account.email, hd: account.domain ?? undefined };
  await tried(browser);
  const other = new HostBrowser(app);
  const start = await other.ask(`${HOME}/auth/start/google`);
  await other.ask(backWith(new URL(start.to ?? HOME).searchParams));
  const asked = await other.ask(`${HOME}/api/copy/sign-in`);
  const { owner, ownerAccount } = memory.store.kept?.settings ?? {};
  assert.deepEqual([owner, ownerAccount, asked.status], [nameEmail('Ola'), account.email, 200]);
  assert.equal(memory.store.log.at(-1)?.summary, 'Google sign-in: switched on');
});
