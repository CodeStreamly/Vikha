// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A copy an invitation into waits for Omar's account (#388): Acme, Dana's and the copy's first, and Quillbrook,
 * Nadia's, beside it, each at its address, served over memory as the running server serves them.
 *
 * @remarks
 * Omar's account signs in with `code-1` and is in neither workspace until a test says so.
 */
import { workspaceMember, type WorkspaceMember } from '@vikha/domain';
import type { SeatsKept } from '../src/application/ports.ts';
import { InvitationService } from '../src/application/invitations.ts';
import { SignInService } from '../src/application/signIn.ts';
import { doorOf } from '../src/application/signInDoor.ts';
import type { Door, SignedIn } from '../src/application/signInPorts.ts';
import type { KeptSignIn } from '../src/application/switcher.ts';
import { TeamAccess } from '../src/application/teamAccess.ts';
import { makeApp } from '../src/interface/http.ts';
import { signInLine } from '../src/interface/signInCookies.ts';
import { slotFor } from '../src/interface/signIns.ts';
import { CountingSecrets, StoppedMoment } from './access.ts';
import { makeKeptWorkspace } from './copying.ts';
import { makeEmail } from './factories.ts';
import { HostBrowser, type AnswerAt } from './hostBrowser.ts';
import { makeSentInvitation, MemoryInvitations } from './inviting.ts';
import { MemoryWorkspaces } from './memoryWorkspaces.ts';
import { openNamedCopy, servedOver, type NamedMemoryCopy } from './naming.ts';
import { folder, KeptReports, services } from './serving.ts';
import { makeSession, makeSignedIn, MemoryIdentities } from './signingIn.ts';
import { makeEntered, makeKeptSignIn } from './switching.ts';

/** The copy's own address where it is on the internet. */
export const NET = 'https://vikha.acme.example';

/** The host names a copy on the internet answers, those of one whose workspaces have none, and of one on its own machine. */
const HOSTS = {
  net: ['vikha.acme.example', '*.vikha.acme.example'],
  alone: ['vikha.acme.example'],
  machine: ['vikha.local', '*.vikha.local'],
} as const;

/** Omar's account, vouched for by the provider he signs in with. */
export function makeOmar(over: Partial<SignedIn> = {}): SignedIn {
  return makeSignedIn({ id: 'person-2', email: makeEmail('omar'), name: 'Omar', ...over });
}

/** The copy, and what is behind it. */
interface WaitingCopy {
  readonly app: ReturnType<typeof makeApp>;
  /** A browser on it, with no cookies yet. */
  readonly browser: HostBrowser;
  readonly named: NamedMemoryCopy;
  readonly identities: MemoryIdentities;
  readonly store: MemoryInvitations;
  /** What the copy reported. */
  readonly reports: KeptReports['reports'];
}

/** Acme, nobody's yet, and Quillbrook, Nadia's, beside it. */
function makeTwo(): MemoryWorkspaces {
  const kept = new MemoryWorkspaces(makeKeptWorkspace());
  const quillbrook = makeKeptWorkspace({ name: 'Quillbrook' });
  const settings = { ...quillbrook.settings, owner: makeEmail('nadia') };
  kept.beside.push({ ...quillbrook, id: 'quill-1', address: 'quillbrook', settings });
  return kept;
}

/**
 * Where the copy is, whose account signs in, whether it never held a workspace, whether its sign-up is open, and whom
 * its environment names as its owner (null: nobody).
 */
interface Waiting {
  readonly on?: keyof typeof HOSTS;
  readonly account?: SignedIn;
  readonly isEmpty?: boolean;
  readonly isSignUpOpen?: boolean;
  readonly namedOwner?: string | null;
}

/**
 * The copy with Acme, Dana's, and Quillbrook, Nadia's, or with no workspace: on the internet unless a test says;
 * `account` signs in.
 */
export async function waitingCopy({
  on = 'net',
  account = makeOmar(),
  isEmpty = false,
  isSignUpOpen = false,
  namedOwner = null,
}: Waiting = {}): Promise<WaitingCopy> {
  const named = await openNamedCopy(isEmpty ? new MemoryWorkspaces() : makeTwo());
  await named.first.copy.enter(makeEmail());
  const store = new MemoryInvitations(named.first.members);
  store.shown.set('quill-1', { name: 'Quillbrook', logo: 'data:image/png;base64,QQ==' });
  const team = new TeamAccess(named.first.copy, named.first.members);
  const parts = { team, store, secrets: new CountingSecrets(), moment: new StoppedMoment() };
  const invitations = new InvitationService(parts);
  const identities = new MemoryIdentities(account);
  const belongs: Door['belongs'] = (email, at) => named.workspaces.belongs(email, at);
  const isInvited = (email: string): Promise<boolean> => invitations.hasOpen(email);
  const holdsNone = (): Promise<boolean> => named.workspaces.holdsNone();
  const door = doorOf(named.first.copy, { isSignUpOpen, namedOwner, holdsNone, belongs, isInvited });
  const signIn = new SignInService(identities, new CountingSecrets(), door);
  const [root, reporter] = [folder(), new KeptReports()];
  const wide = { isSignUpOpen, namedOwner, invitations, signIn };
  const served = servedOver({ ...(await services(root, reporter)), ...wide }, named);
  const app = makeApp(served.first(), { static: root, hosts: new Set(HOSTS[on]) }, served);
  return { app, browser: new HostBrowser(app), named, identities, store, reports: reporter.reports };
}

/** The name and owner of every workspace the copy holds, its first one first. */
export function ownersIn({ named }: Pick<WaitingCopy, 'named'>): unknown[] {
  const { kept, beside } = named.first.store;
  return [kept, ...beside].filter((one) => one !== null).map(({ name, settings }) => [name, settings.owner]);
}

/** Lumen Works asked for at `lumen`, empty, by whoever is in this browser. */
export function lumenFrom(browser: HostBrowser, origin = NET): Promise<AnswerAt> {
  return browser.ask(`${origin}/api/workspaces`, { method: 'POST', body: { name: 'Lumen Works', address: 'lumen' } });
}

/** Omar invited into this workspace (Acme unless a test says) by Dana, as finance. */
export async function invited({ store }: WaitingCopy, workspace = 'workspace-1', email?: string): Promise<void> {
  const sent = makeSentInvitation(`token of ${workspace}`);
  const { change } = sent;
  const theirs = { ...change, ...(email === undefined ? {} : { email }) };
  const judge = (kept: SeatsKept): WorkspaceMember =>
    email === undefined ? change.judge(kept) : { ...change.judge({ ...kept, members: [] }), email };
  await store.send(workspace, { ...sent, change: { ...theirs, judge } });
}

/** Omar an active member of this workspace. */
export async function madeMember({ named }: WaitingCopy, workspace = 'workspace-1'): Promise<void> {
  const member = workspaceMember({ email: makeEmail('omar'), person: null, role: 'member' });
  await named.first.members.keep(workspace, { member, by: makeEmail(), note: '' });
}

/** Omar's card, with his address, on the team of Acme as this person of the chart. */
export async function carded({ named }: WaitingCopy, account: string): Promise<void> {
  const omar = { name: 'Omar', account, email: makeEmail('omar') };
  await named.first.copy.edit(
    (held) => {
      const others = (held.settings.team?.person ?? []).filter((one) => one.account !== account);
      return { ...held, settings: { ...held.settings, team: { person: [...others, omar] } } };
    },
    { by: makeEmail(), comment: '', summary: 'Team' },
  );
}

/** Omar's place in this workspace: his state there; null when it has no row of his. */
export async function omarsState({ named }: WaitingCopy, workspace = 'workspace-1'): Promise<string | null> {
  const rows = await named.first.members.kept(workspace);
  return rows.find(({ email }) => email === makeEmail('omar'))?.state ?? null;
}

/** A browser's sign-in of this live account, its access token `access-<id>`, with Acme entered unless a test says. */
export function heldAs(copy: WaitingCopy, account: SignedIn, over: Partial<KeptSignIn> = {}): KeptSignIn {
  const session = makeSession({ access: `access-${account.id}`, refresh: `refresh-${account.id}` });
  copy.identities.live.set(session.access, account);
  const way = { kind: 'account', session, email: account.email } as const;
  const entered = [makeEntered({ id: 'workspace-1' })];
  return makeKeptSignIn({ slot: slotFor('account', account.id), way, entered, ...over });
}

/** The copy's browser holding these sign-ins at this address, and this workspace open. */
export function holding({ browser }: WaitingCopy, origin: string, held: readonly KeptSignIn[], open?: string): void {
  const opened = open === undefined ? [] : [`vikha_workspace=${open}; Path=/`];
  browser.keep(new URL(origin).hostname, [...held.map((one) => signInLine(one)), ...opened]);
}

/** The copy's browser holding the session of this live account as its lone one. */
export function holdingLone({ browser, identities }: WaitingCopy, account: SignedIn): void {
  const access = `access-${account.id}`;
  identities.live.set(access, account);
  browser.keep(new URL(NET).hostname, [`vikha_access=${access}; Path=/`]);
}
