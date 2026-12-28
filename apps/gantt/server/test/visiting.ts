// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A browser visiting the switcher's app with each workspace at its address, and what is kept as people come in (#388):
 * the days, and Omar's account signing in.
 */
import { SignInService } from '../src/application/signIn.ts';
import type { Membership } from '../src/application/workspacePorts.ts';
import type { Services } from '../src/interface/services.ts';
import { CountingSecrets } from './access.ts';
import { openKeptCopy } from './copying.ts';
import { makeEmail } from './factories.ts';
import { HostBrowser, type AnswerAt } from './hostBrowser.ts';
import { makeSignedIn, MemoryIdentities } from './signingIn.ts';
import { switcherApp, type Around } from './switcherApp.ts';
import type { MemorySwitcherWorkspaces } from './switching.ts';

/** A browser, and the workspaces that keep the days people came in. */
interface Visit {
  readonly browser: HostBrowser;
  readonly workspaces: MemorySwitcherWorkspaces;
}

/** A browser on the switcher's app, each workspace at its address, and the workspaces that keep the days. */
export async function visiting(over: Partial<Services> = {}, around: Around = {}): Promise<Visit> {
  const { app, workspaces } = await switcherApp(over, { hosts: ['vikha.local', '*.vikha.local'], ...around });
  return { browser: new HostBrowser(app), workspaces };
}

/** The same, where Omar's account signs in with `code-1` and is in these workspaces, on a copy of these hosts if named. */
export async function visitingAsOmar(
  memberships: readonly Membership[],
  around: Pick<Around, 'hosts'> = {},
): Promise<Visit> {
  const memory = await openKeptCopy();
  const email = makeEmail('omar');
  memory.belonging.theirs.set(
    email,
    memberships.map(({ id }) => id),
  );
  const omar = makeSignedIn({ id: 'person-2', email, name: 'Omar' });
  const signIn = new SignInService(new MemoryIdentities(omar), new CountingSecrets(), memory.door);
  return visiting({ signIn }, { others: { [email]: memberships }, ...around });
}

/** The browser's account signed in at this address, from this page of it (the start when none is said): its last answer. */
export async function signInAt(browser: HostBrowser, origin: string, page?: string): Promise<AnswerAt> {
  const from = page === undefined ? '' : `?page=${encodeURIComponent(page)}`;
  await browser.ask(`${origin}/auth/start/google${from}`);
  return browser.ask(`${origin}/auth/back?code=code-1&state=secret-1`);
}

/** The days kept, each as its workspace and the day, by the workspace's id. */
export function daysIn({ visits }: MemorySwitcherWorkspaces): string[][] {
  return [...visits].map(([whose, day]) => [whose.slice(0, whose.indexOf(' ')), day]).sort();
}

/** The start a sign-in ends on for an account in no team, let in by nobody: why, and which account it was. */
export function refusedStart(email: string): string {
  const told = { signIn: `${email} may not sign in to this copy; ask its owner to add you` };
  const query = Object.entries({ ...told, signInWhy: 'not-a-member', signInAccount: email });
  return `/?${query.map(([name, value]) => `${name}=${encodeURIComponent(value)}`).join('&')}`;
}
