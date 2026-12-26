// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A copy with a workspace that has its owner's account and one that has none (#768), served over memory as the running
 * server serves them: Acme, Ola's, her account `ola@acme.example` beside her name, with Omar in it by his name; and
 * Quillbrook, Dana's by her name alone.
 *
 * @remarks
 * Called without a socket. Ola's account signs in with `code-1`. Whom the copy's sign-in lets in is a value a test may
 * change while the copy runs.
 */
import { workspaceMember } from '@vikha/domain';
import type { SignInNow } from '../src/domain/accountAlone.ts';
import { nameEmail } from '../src/domain/enteredNames.ts';
import { SignInService } from '../src/application/signIn.ts';
import { doorOf } from '../src/application/signInDoor.ts';
import { makeApp } from '../src/interface/http.ts';
import type { Services, ServedWorkspaces } from '../src/interface/services.ts';
import { CountingSecrets } from './access.ts';
import { makeKeptWorkspace } from './copying.ts';
import { makeEmail } from './factories.ts';
import { enterAt, HostBrowser } from './hostBrowser.ts';
import { MemoryWorkspaces } from './memoryWorkspaces.ts';
import { openNamedCopy, servedOver, type NamedMemoryCopy } from './naming.ts';
import { folder, KeptReports, services } from './serving.ts';
import { makeSignedIn, MemoryIdentities, NOBODY } from './signingIn.ts';
import { makeWorkspaceSettings } from './workspaces.ts';

/** The copy, and what a test changes in it. */
export interface EnteredCopy {
  readonly named: NamedMemoryCopy;
  readonly served: ServedWorkspaces;
  /** Whom its sign-in lets in now. */
  readonly now: { -readonly [Key in keyof SignInNow]: SignInNow[Key] };
  /** A new browser on it, with no cookies. */
  readonly browser: () => HostBrowser;
}

/** Acme, Ola's by her name and her account, and Quillbrook, Dana's by her name, beside it. */
function makeBoth(): MemoryWorkspaces {
  const acme = makeWorkspaceSettings({ owner: nameEmail('Ola'), ownerAccount: makeEmail('ola') });
  const kept = new MemoryWorkspaces(makeKeptWorkspace({ settings: acme }));
  const settings = makeWorkspaceSettings({ owner: nameEmail('Dana') });
  const quillbrook = makeKeptWorkspace({ name: 'Quillbrook', settings });
  kept.beside.push({ ...quillbrook, id: 'quill-1', address: 'quillbrook' });
  return kept;
}

/** What a test says of the copy: its host names, whom its sign-in lets in, some of its services. */
interface Opening {
  readonly hosts?: readonly string[];
  readonly now?: EnteredCopy['now'];
  readonly over?: Partial<Services>;
}

/** The copy: on its own machine unless a test says, anybody's account let in. */
export async function openEntered({
  hosts = ['vikha.local', '*.vikha.local'],
  now = { isOnOwnMachine: true, audience: { kind: 'anyone' } },
  over = {},
}: Opening = {}): Promise<EnteredCopy> {
  const named = await openNamedCopy(makeBoth(), () => now);
  const entry = named.entryIn(named.first.copy);
  for (const name of ['Ola', 'Dana', 'Omar']) await entry.kept(name);
  const member = workspaceMember({ email: nameEmail('Omar'), person: null, role: 'member' });
  await named.first.members.keep('workspace-1', { member, by: makeEmail('ola'), note: '' });
  const belongs = (email: string): Promise<boolean> => named.workspaces.belongs(email);
  const account = makeSignedIn({ id: 'person-3', email: makeEmail('ola'), name: 'Ola Berg' });
  const identities = new MemoryIdentities(account);
  const signIn = new SignInService(identities, new CountingSecrets(), doorOf(named.first.copy, { ...NOBODY, belongs }));
  const root = folder();
  const served = servedOver({ ...(await services(root, new KeptReports())), signIn, ...over }, named);
  const app = makeApp(served.first(), { static: root, hosts: new Set(hosts) }, served);
  return { named, served, now, browser: () => new HostBrowser(app) };
}

/** A browser that came in at this address by this name while the names were a way in, before Ola's account was let in. */
export async function cameByName(copy: EnteredCopy, origin: string, name = 'Ola'): Promise<HostBrowser> {
  const { audience } = copy.now;
  copy.now.audience = null;
  const browser = copy.browser();
  await enterAt(browser, origin, name);
  copy.now.audience = audience;
  return browser;
}

/** Sign in at this address with Ola's account. */
export async function signedInAt(browser: HostBrowser, origin: string): Promise<void> {
  const { to } = await browser.ask(`${origin}/auth/start/google`);
  const back = new URL(new URL(to ?? '').searchParams.get('back') ?? '');
  back.searchParams.set('code', 'code-1');
  await browser.ask(back.href);
}

/** Acme as its store holds it, with this name given back to Ola there, as the command in another process keeps it. */
export function giveBackInStore({ named }: EnteredCopy, name: string): void {
  const { store } = named.first;
  if (store.kept === null) throw new Error('Acme is not kept');
  store.kept = { ...store.kept, settings: { ...store.kept.settings, ownerName: nameEmail(name) } };
}
