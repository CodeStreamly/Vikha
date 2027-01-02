// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A save on the page that was kept, the database away for what is read right after it, is told as one that may have been
 * kept: never as one that was not, with no advice to ask again.
 *
 * @remarks
 * Called without a socket, as the router answers. The saves of the plan's own records are `savesWhenBusy.test.ts`'s, a
 * connected client's are `clientsThenAway.test.ts`'s.
 */
import assert from 'node:assert/strict';
import { workspaceMember } from '@vikha/domain';
import { test } from 'vitest';
import { awayAfter, cameOf, MAYBE_KEPT, type Came, type Save } from '../awayAfter.ts';
import { makeNewcomer, openCopy } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { HOME, type AnswerAt } from '../hostBrowser.ts';
import { makeSentInvitation } from '../inviting.ts';
import { MemoryMembers } from '../memoryMembers.ts';
import { makeCopyClient, stopTheClock } from '../ownSignIn.ts';
import { makeSignedInApp, sendingAsDana } from '../signedIn.ts';
import { openOlas, SAVE, tried, type Olas } from '../signInTrials.ts';
import { signInAt } from '../visiting.ts';
import { NET, omarsState, waitingCopy } from '../waiting.ts';
import { makeWorkspaceChange } from '../workspaces.ts';

stopTheClock();

/** Omar made finance by Dana. */
async function memberChanged(): Promise<Came> {
  const members = new MemoryMembers();
  const send = sendingAsDana(await makeSignedInApp(makeEmail(), members));
  awayAfter([members, 'change'], [members, 'kept']);
  const member = workspaceMember({ email: makeEmail('omar'), person: null, role: 'finance' });
  const [status, body] = await send('/api/members', 'PUT', JSON.stringify({ member, note: '' }));
  return cameOf({ status, body }, members.changes.length === 1);
}

/** The workspace called otherwise by Dana. */
async function settingsSaved(): Promise<Came> {
  const app = await makeSignedInApp(makeEmail());
  const { copy, store } = app.memory;
  awayAfter([copy, 'change'], [copy, 'team']);
  const workspace = makeWorkspaceChange({ name: 'Lumen Works', token: 'token-2' });
  const sent = { workspace, why: { comment: '', summary: 'Renamed' } };
  const [status, body] = await sendingAsDana(app)('/api/workspace', 'PUT', JSON.stringify(sent));
  return cameOf({ status, body }, store.kept?.name === 'Lumen Works');
}

/** The example of a workspace deleted by Dana, who made it. */
async function exampleDeleted(): Promise<Came> {
  const { copy, members, store } = await openCopy();
  await copy.welcome(makeNewcomer({ email: makeEmail() }));
  const app = await makeSignedInApp(makeEmail(), members, { swapped: { workspace: copy } });
  awayAfter([copy, 'clearExample'], [copy, 'team']);
  const [status, body] = await sendingAsDana(app)('/api/workspace/example', 'DELETE');
  return cameOf({ status, body }, store.kept?.settings.origin === 'made');
}

/** Omar's account let into Acme, its invitation used up by this method of the store, as they ask for it so. */
async function omarLetIn(
  method: string,
  ask: (copy: Awaited<ReturnType<typeof waitingCopy>>) => Promise<AnswerAt>,
): Promise<Came> {
  const copy = await waitingCopy();
  await copy.store.send('workspace-1', { ...makeSentInvitation('token'), digest: 'sha:token' });
  const { members } = copy.named.first;
  const back = awayAfter([copy.store, method], [members, 'kept']);
  const answer = await ask(copy);
  back();
  return cameOf(answer, (await omarsState(copy)) === 'active');
}

/** The ways an invitation is used up and its workspace opened in one. */
const INVITED: readonly Save[] = [
  [
    'an invitation accepted from the list',
    () =>
      omarLetIn('redeemOpen', async ({ browser }) => {
        await signInAt(browser, NET);
        const body = { workspace: 'workspace-1', email: makeEmail('omar') };
        return browser.ask(`${NET}/api/invitations/accept-open`, { method: 'POST', body });
      }),
  ],
  [
    'an invitation used by signing in from its page',
    () =>
      omarLetIn('redeem', async ({ browser }) => {
        await browser.ask(`${NET}/api/invitations/read`, { method: 'POST', body: { token: 'token' } });
        return signInAt(browser, NET, '/invite');
      }),
  ],
];

/** Ola's copy with `client-1` in use and `client-2` on trial, this asked of it, and whether it was kept. */
async function signInChanged(
  save: (copy: Olas) => ReturnType<typeof awayAfter>,
  ask: (copy: Olas) => Promise<AnswerAt>,
  isKept: (copy: Olas) => boolean,
): Promise<Came> {
  const copy = await openOlas(makeCopyClient());
  save(copy);
  return cameOf(await ask(copy), isKept(copy));
}

/** What Ola changes of the copy's own sign-in. */
const SIGN_IN: readonly Save[] = [
  [
    'a client put on trial',
    () =>
      signInChanged(
        ({ trials }) => awayAfter([trials, 'keep'], [trials, 'kept']),
        ({ browser }) => browser.ask(`${HOME}/api/copy/sign-in`, { method: 'PUT', body: SAVE }),
        ({ trials }) => trials.saves === 2,
      ),
  ],
  [
    'a trial dropped',
    () =>
      signInChanged(
        ({ trials }) => awayAfter([trials, 'drop'], [trials, 'kept']),
        ({ browser }) => browser.ask(`${HOME}/api/copy/sign-in/trial`, { method: 'DELETE' }),
        ({ trials }) => trials.trial === null,
      ),
  ],
  [
    'the client in use removed',
    () =>
      signInChanged(
        ({ own, memory }) => awayAfter([own, 'remove'], [memory.copy, 'edit']),
        ({ browser }) => browser.ask(`${HOME}/api/copy/sign-in`, { method: 'DELETE' }),
        ({ own }) => own.inUse() === null,
      ),
  ],
  [
    'a client taken into use by its trial',
    () =>
      signInChanged(
        ({ own, memory }) => awayAfter([own, 'keep'], [memory.copy, 'nameRead']),
        ({ browser }) => tried(browser),
        ({ own }) => own.inUse()?.id === 'client-2',
      ),
  ],
];

/** Every save here. */
const SAVES: readonly Save[] = [
  ['the access of a person', memberChanged],
  ['the settings of the workspace', settingsSaved],
  ['the example deleted', exampleDeleted],
  ...INVITED,
  ...SIGN_IN,
];

test.each(SAVES)('%s is told as maybe kept when what is read after it could not be', async (_name, came) => {
  assert.deepEqual(await came(), MAYBE_KEPT);
});
