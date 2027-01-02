// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A save of the page goes by the sign-in its copy had when the request came: refused, and nothing kept, where one was set
 * up or taken away by the time it is written.
 *
 * @remarks
 * The workspace's owner adds a status: Ola, entered by name on a copy without sign-in, or Dana, signed in on one with it.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { SignInService } from '../../src/application/signIn.ts';
import { makeApp } from '../../src/interface/http.ts';
import type { Services } from '../../src/interface/services.ts';
import { makeEmail } from '../factories.ts';
import { enterAt, HostBrowser } from '../hostBrowser.ts';
import { makeEntry } from '../naming.ts';
import { folder, KeptReports, services, signedInCopy } from '../serving.ts';
import { makeStatusAdded } from '../work.ts';

/** The copy on its own machine. */
const LOCAL = 'http://127.0.0.1';

/** The services of a copy, its sign-in the one a test may set up or take away. */
type Served = Services & { signIn: SignInService | null };

/** A browser whose person owns the workspace of these services, and the sign-in the copy has then. */
type Entering = (browser: HostBrowser, served: Served, signIn: SignInService) => Promise<void>;

/** Ola enters by name, the copy having no sign-in. */
const byName: Entering = async (browser) => {
  await enterAt(browser, LOCAL);
};

/** Dana is signed in, the copy having a sign-in. */
const signedIn: Entering = async (browser, served, signIn) => {
  served.signIn = signIn;
  await served.workspace.enter(makeEmail());
  browser.keep('127.0.0.1', ['vikha_access=access-5; Path=/']);
};

/** What the owner is answered who adds a status, this sign-in the copy's once the save comes to the line of the plan. */
async function savedAs(
  entering: Entering,
  signInThen: (now: SignInService) => SignInService | null,
): Promise<readonly [status: number, added: number]> {
  const { copy: workspace, signIn, team } = await signedInCopy();
  const base = await services(folder(), new KeptReports());
  const served: Served = { ...base, workspace, team, entry: makeEntry(workspace) };
  const browser = new HostBrowser(makeApp(served, { static: folder(), hosts: new Set() }));
  await entering(browser, served, signIn);
  const { plan, work } = served;
  const [rebuiltAfter, before] = [plan.rebuiltAfter.bind(plan), (await work.read()).statuses.length];
  plan.rebuiltAfter = (...asked) => {
    served.signIn = signInThen(signIn);
    return rebuiltAfter(...asked);
  };
  const body = { change: makeStatusAdded(), comment: '' };
  const { status } = await browser.ask(`${LOCAL}/api/workspace/work`, { method: 'POST', body });
  return [status, (await work.read()).statuses.length - before];
}

test('a save of one entered by name is refused once sign-in was set up while it waited, nothing kept', async () => {
  assert.deepEqual(await savedAs(byName, (signIn) => signIn), [403, 0]);
});

test('a save of one signed in is refused once sign-in was taken away while it waited, nothing kept', async () => {
  assert.deepEqual(await savedAs(signedIn, () => null), [403, 0]);
});

test.each([
  ['entered by name', byName, null],
  ['signed in', signedIn, true],
] as const)('a save of one %s is kept while the copy’s sign-in is what it was', async (_how, entering, has) => {
  assert.deepEqual(await savedAs(entering, (signIn) => has && signIn), [200, 1]);
});
