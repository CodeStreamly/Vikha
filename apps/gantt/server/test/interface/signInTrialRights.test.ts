// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Who may run the trial of the copy's own Google client: the one who sets the sign-in up, at its start and again at its
 * end, and signed in with an account only with that same account.
 *
 * @remarks
 * Called without a socket, of the copy Acme and Lumen Works share (`test/sharedCopy.ts`): Nadia owns Acme, its first
 * workspace, Omar administers it, Dana is on its team, Lee owns Lumen Works; each is signed in with an account.
 * `client-1` is in use, `client-2` on trial for anyone.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { openChangingCopy } from '../changingSignIn.ts';
import { makeEmail } from '../factories.ts';
import { HostBrowser } from '../hostBrowser.ts';
import { makeCopyClient, makeReturns, stopTheClock } from '../ownSignIn.ts';
import { linesWritten, MACHINE, makeAcme, makeAdministrator, SERVER, sharedCopy } from '../sharedCopy.ts';
import { AT, makePassing, makeToTry, openSettingUp, type SettingUp } from '../signInClients.ts';
import { standing, trialOf } from '../signInTrials.ts';

stopTheClock();

/** Who signs in to the shared copy. */
type Who = 'nadia' | 'omar' | 'dana' | 'lee';

/** The shared copy at a host, the setting up of its sign-in, and one person's browser on it. */
interface Shared extends SettingUp {
  readonly origin: string;
  readonly browser: HostBrowser;
  readonly copy: Awaited<ReturnType<typeof sharedCopy>>;
}

/** The copy at this host with `client-2` on trial, this person signed in, this workspace open (their first by default). */
async function openAs(who: Who, host = SERVER, open = ''): Promise<Shared> {
  const up = await openSettingUp(makeCopyClient(), makeReturns(undefined, [host]));
  await up.trials.keep(makeToTry({ audience: 'anyone' }), 'Nadia');
  const copy = await sharedCopy(host, { signInSetup: up.setup });
  const browser = new HostBrowser(copy.app);
  browser.keep(host, [`vikha_access=${who}-1;`, ...(open === '' ? [] : [`vikha_workspace=${open};`])]);
  return { ...up, origin: `https://${host}`, browser, copy };
}

/** The trial run in this browser, this account coming back, `before` the answer comes: where it ends. */
async function tried(
  { browser, origin, provider }: Shared,
  email: string,
  before?: () => unknown,
): Promise<string | null> {
  provider.back = { account: makePassing({ email, domain: null }), unvouched: null };
  const { to } = await browser.ask(`${origin}${trialOf('client-2', '/#/settings')}`);
  await before?.();
  const state = new URL(to ?? origin).searchParams.get('state') ?? '';
  const back = new URLSearchParams({ code: 'code-1', state });
  return (await browser.ask(`${origin}/auth/back?${back.toString()}`)).to;
}

for (const [says, who, host] of [
  ['on a server a member of the first workspace', 'dana', SERVER],
  ['on a server an administrator of the first workspace', 'omar', SERVER],
  ['on a server the owner of another workspace', 'lee', SERVER],
  ['on its own machine a member', 'dana', MACHINE],
  ['on its own machine an administrator', 'omar', MACHINE],
] as const) {
  test(`${says} begins no trial, and ends on the page they asked from with why`, async () => {
    const { browser, origin } = await openAs(who, host);
    const cookies = browser.set.length;
    const { status, to } = await browser.ask(`${origin}${trialOf('client-2', '/#/settings')}`);
    const told =
      '/?signIn=Only%20the%20owner%20of%20this%20copy%20sets%20up%20its%20Google%20sign-in&signInWhy=trial#/settings';
    assert.deepEqual([status, to, browser.set.length], [302, told, cookies]);
  });
}

test('one who names nobody begins none, on a copy with sign-in or without; nor does anyone where the environment names a server', async () => {
  const [open, closed] = [await openChangingCopy(), await openChangingCopy(makeCopyClient())];
  const nobody = [open, closed].map(({ send }) => send({ url: 'https://vikha.local/auth/trial' }));
  const { app } = await sharedCopy(SERVER, { signInSetup: null });
  const nadias = new HostBrowser(app);
  nadias.keep(SERVER, ['vikha_access=nadia-1;']);
  const named = await nadias.ask(`https://${SERVER}/auth/trial`);
  const answers = await Promise.all(nobody);
  assert.deepEqual(
    [...answers.map(({ status }) => status), named.status, named.body],
    [302, 401, 404, { error: 'Not Found' }],
  );
  assert.deepEqual(
    [answers[0]?.headers.get('location'), answers[0]?.headers.getSetCookie()],
    ['/?signIn=Only%20the%20owner%20of%20this%20copy%20sets%20up%20its%20Google%20sign-in&signInWhy=trial', []],
  );
});

for (const [says, who, host, open, where] of [
  ['on a server the copy’s owner', 'nadia', SERVER, 'workspace-1', 'Acme'],
  ['on a server the copy’s owner in another workspace', 'nadia', SERVER, 'lumen-1', 'Acme'],
  ['on its own machine the owner of another workspace', 'lee', MACHINE, 'lumen-1', 'Lumen Works'],
] as const) {
  test(`${says} passes with the account they are signed in with: a line in ${where}, and nothing linked`, async () => {
    const shared = await openAs(who, host, open);
    const { store, members } = shared.copy;
    await members.keep('lumen-1', { member: makeAdministrator('nadia'), by: makeEmail('lee'), note: '' });
    const lines = linesWritten(store);
    const ended = await tried(shared, makeEmail(who));
    assert.deepEqual([ended, shared.own.inUse()?.id, shared.trials.trial], ['/#/settings', 'client-2', null]);
    const accounts = [store.kept, ...store.beside].map((one) => one?.settings.ownerAccount);
    const line = `${where}, ${makeEmail(who)}: Google sign-in: switched on`;
    assert.deepEqual([lines, accounts], [[line], [undefined, undefined]]);
  });
}

for (const host of [SERVER, MACHINE]) {
  test(`at ${host} another account than the one signed in fails the trial, and links nothing`, async () => {
    const shared = await openAs('nadia', host);
    const ended = await tried(shared, makeEmail('zoe'));
    const reason = 'Sign in with the account you are signed in to Vikha with';
    assert.deepEqual(
      [ended, shared.own.inUse()?.id, shared.trials.trial?.failure],
      ['/#/settings', 'client-1', { kind: 'otherAccount', reason, at: AT }],
    );
    assert.deepEqual([shared.copy.store.kept?.settings.ownerAccount, shared.copy.store.log], [undefined, []]);
  });
}

test('on its own machine each workspace keeps its own owner’s pass, whoever passed after them', async () => {
  const nadias = await openAs('nadia', MACHINE);
  const lees = { ...nadias, browser: new HostBrowser(nadias.copy.app) };
  lees.browser.keep(MACHINE, ['vikha_access=lee-1;', 'vikha_workspace=lumen-1;']);
  const lines = linesWritten(nadias.copy.store);
  await tried(nadias, makeEmail('nadia'));
  for (let pass = 0; pass < 2; pass += 1) await tried(lees, makeEmail('lee'));
  const read = await Promise.all([nadias, lees].map(({ browser }) => standing(browser, 'state', 'tested')));
  const passed = { name: 'Dana Reyes', domain: null, at: AT };
  assert.deepEqual(read, [
    ['on', { ...passed, email: makeEmail('nadia') }],
    ['on', { ...passed, email: makeEmail('lee') }],
  ]);
  assert.deepEqual(lines, [
    `Acme, ${makeEmail('nadia')}: Google sign-in: switched on`,
    `Lumen Works, ${makeEmail('lee')}: Google sign-in: the owner's account passed the test`,
  ]);
});

test('on a server a pass is kept with the client alone, in no workspace', async () => {
  const shared = await openAs('nadia');
  await tried(shared, makeEmail('nadia'));
  const { store } = shared.copy;
  const kept = [store.kept, ...store.beside].map((one) => one?.settings.signInPass);
  assert.deepEqual([shared.own.inUse()?.tested?.email, kept], [makeEmail('nadia'), [undefined, undefined]]);
});

test('on a server the client in use that passes once more adds no line to the history', async () => {
  const shared = await openAs('nadia');
  const lines = linesWritten(shared.copy.store);
  for (let pass = 0; pass < 2; pass += 1) await tried(shared, makeEmail('nadia'));
  assert.deepEqual([lines, shared.trials.saves], [[`Acme, ${makeEmail('nadia')}: Google sign-in: switched on`], 2]);
});

test('a session renewed as the trial ends is kept in the browser, and the proof of the trial dropped', async () => {
  const shared = await openAs('dana');
  const { copy, browser, origin } = shared;
  copy.store.kept = makeAcme('dana');
  browser.keep(SERVER, ['vikha_refresh=refresh-1;']);
  await tried(shared, makeEmail(), () => {
    copy.identities.live.delete('dana-1');
  });
  const after = await browser.ask(`${origin}/api/session`);
  assert.deepEqual([after.status, shared.own.inUse()?.id], [200, 'client-2']);
  assert.deepEqual(browser.names(SERVER), ['vikha_access', 'vikha_refresh']);
});

test('on a server the answer of one who is the copy’s owner no more since they began changes nothing', async () => {
  const shared = await openAs('nadia');
  const { copy, own, trials, provider } = shared;
  const ended = await tried(shared, makeEmail('nadia'), () => {
    copy.store.kept = makeAcme('omar');
  });
  assert.deepEqual(
    [ended, own.inUse()?.id, trials.trial?.failure, provider.exchanged],
    ['/#/settings', 'client-1', null, []],
  );
});

test('the one the copy was handed to does not finish, in the same browser, the trial its owner before began', async () => {
  const shared = await openAs('nadia');
  const { copy, own, trials, browser } = shared;
  await tried(shared, makeEmail('omar'), () => {
    copy.store.kept = makeAcme('omar');
    browser.keep(SERVER, ['vikha_access=omar-1;']);
  });
  assert.deepEqual([own.inUse()?.id, trials.trial?.failure], ['client-1', null]);
});

test('on its own machine one still in the workspace who owns it no more finishes no trial begun from it', async () => {
  const shared = await openAs('nadia', MACHINE);
  const { first, members } = shared.copy;
  const entry = { by: makeEmail('nadia'), comment: '', summary: 'Handed over' };
  const ended = await tried(shared, makeEmail('nadia'), async () => {
    await members.keep('workspace-1', { member: makeAdministrator('nadia'), by: makeEmail('omar'), note: '' });
    await first.edit((held) => ({ ...held, settings: makeAcme('omar').settings }), entry);
  });
  assert.deepEqual(
    [ended, shared.own.inUse()?.id, shared.trials.trial?.failure, shared.provider.exchanged],
    ['/#/settings', 'client-1', null, []],
  );
});

test('a pass with an account links nothing, also while the copy holds its first workspace as another’s', async () => {
  const shared = await openAs('lee', SERVER, 'lumen-1');
  const { store } = shared.copy;
  store.kept = makeAcme('lee');
  await tried(shared, makeEmail('lee'));
  assert.deepEqual([shared.own.inUse()?.id, store.kept.settings.ownerAccount], ['client-2', undefined]);
});
