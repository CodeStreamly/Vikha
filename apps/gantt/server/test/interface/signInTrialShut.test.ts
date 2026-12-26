// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The trial of the copy's own Google client where a pass changes who a name is (#768): one that shuts the name out at once
 * is still written into the workspace it is of, and the owner's own by their account drops a name another process gave.
 *
 * @remarks
 * The copy is `test/entering.ts`'s; Quillbrook is Dana's by her name, her account beside it since a client used
 * before.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { SignInNow } from '../../src/domain/accountAlone.ts';
import { giveBackInStore, openEntered, signedInAt } from '../entering.ts';
import { makeEmail } from '../factories.ts';
import { ACME, enterAt, HOME, QUILLBROOK, type HostBrowser } from '../hostBrowser.ts';
import { makeCopyClient, stopTheClock } from '../ownSignIn.ts';
import { AT, makePassing, makeToTry, openSettingUp } from '../signInClients.ts';
import { trialOf } from '../signInTrials.ts';

stopTheClock();

/** The trial of this client run in this browser at the address, the account the provider sends coming back. */
async function triedAt(browser: HostBrowser, origin: string, client: string): Promise<void> {
  const { to } = await browser.ask(`${origin}${trialOf(client, '/#/settings')}`);
  const state = new URL(to ?? HOME).searchParams.get('state') ?? '';
  await browser.ask(`${origin}/auth/back?${new URLSearchParams({ code: 'code-1', state }).toString()}`);
}

test('AC2: the pass of a name it shuts out is kept in the workspace the trial is of, not in the copy’s first', async () => {
  const up = await openSettingUp();
  await up.trials.keep(makeToTry({ audience: 'anyone' }), 'Dana');
  up.provider.back = { account: makePassing(), unvouched: null };
  const now = {
    isOnOwnMachine: true,
    get audience(): SignInNow['audience'] {
      return up.own.inUse()?.audience ?? null;
    },
  };
  const copy = await openEntered({ now, over: { signInSetup: up.setup } });
  const { store } = copy.named.first;
  const quillbrook = await copy.named.workspaces.of('quill-1');
  await quillbrook?.edit((held) => ({ ...held, settings: { ...held.settings, ownerAccount: makeEmail() } }), {
    ...{ by: 'Dana', comment: '', summary: 'an account beside the name' },
  });
  const browser = copy.browser();
  await enterAt(browser, QUILLBROOK, 'Dana');
  await triedAt(browser, QUILLBROOK, 'client-2');
  const passes = [store.kept, ...store.beside].map((one) => one?.settings.signInPass?.at);
  const session = await browser.ask(`${QUILLBROOK}/api/session`);
  assert.deepEqual([passes, session.status], [[undefined, AT], 401]);
});

test('AC6: the owner’s pass by their account drops a name given back by another process, though it changes nothing else', async () => {
  const up = await openSettingUp(makeCopyClient({ audience: { kind: 'anyone' } }));
  up.provider.back = { account: makePassing({ email: makeEmail('ola') }), unvouched: null };
  const copy = await openEntered({ over: { signInSetup: up.setup } });
  const { store } = copy.named.first;
  const browser = copy.browser();
  await signedInAt(browser, ACME);
  await triedAt(browser, ACME, 'client-1');
  giveBackInStore(copy, 'Priya');
  const given = store.kept?.settings.ownerName;
  await triedAt(browser, ACME, 'client-1');
  assert.deepEqual([typeof given, store.kept?.settings.ownerName, store.log.length], ['string', undefined, 2]);
});
