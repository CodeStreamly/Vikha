// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A copy two companies share, over one store in memory and without a socket: Acme, its first workspace, and Lumen Works
 * beside it, each request served from the workspace of the person who sends it.
 *
 * @remarks
 * Nadia owns Acme, where Omar is an administrator (a manager who edits the settings too) and Dana, on the team, a
 * member; Lee owns Lumen Works; Ola is in neither. Each is signed in with a session named after them. An agent calls
 * with the key of either workspace. The copy answers a public name, so it is a copy on a server, unless a test gives it
 * a local one.
 */
import { workspaceMember, type WorkspaceMember } from '@vikha/domain';
import { SignInService } from '../src/application/signIn.ts';
import { doorOf } from '../src/application/signInDoor.ts';
import type { SettingsStore } from '../src/application/ports.ts';
import { WorkspaceSwitcher } from '../src/application/switcher.ts';
import { TeamAccess } from '../src/application/teamAccess.ts';
import { UpdateService } from '../src/application/updates.ts';
import type { CopyWorkspace } from '../src/application/workspace.ts';
import type { Workspace } from '../src/domain/workspace.ts';
import { keyDigest } from '../src/interface/agentKey.ts';
import { makeApp } from '../src/interface/http.ts';
import { oneWorkspace } from '../src/interface/requestWorkspace.ts';
import type { Services } from '../src/interface/services.ts';
import { CountingSecrets, type StoppedMoment } from './access.ts';
import type { Fetch } from './agent.ts';
import { KeptChannel, KeptNightSwitch } from './channelFakes.ts';
import { calendarOver } from './connecting.ts';
import { makeKeptWorkspace, makeSeedTeam } from './copying.ts';
import type { MemoryMembers } from './memoryMembers.ts';
import { makeEmail } from './factories.ts';
import { MemoryWorkspaces } from './memoryWorkspaces.ts';
import { openNamedCopy } from './naming.ts';
import { keyServed, MemoryAgentKeys } from './agentKeys.ts';
import { folder, KeptReports, services } from './serving.ts';
import { makeSignedIn, MemoryIdentities, NOBODY } from './signingIn.ts';
import { buttonOf, FakeReleases, FakeUpdater, RUNNING } from './updating.ts';
import { makeWorkspaceSettings } from './workspaces.ts';

/** The public name a copy on a server answers. */
export const SERVER = 'vikha.acme.example';

/** The local name a copy on its own machine answers. */
export const MACHINE = 'vikha.local';

/** Who signs in, by the name their session and their email start with. */
type Who = 'nadia' | 'omar' | 'dana' | 'lee' | 'ola';

/** What is asked: the method, the path, and the workspace open in the browser (none: the person's own first). */
type What = readonly [method: string, path: string, open?: string];

/** A request by one of them: its status and its JSON body. */
type SendAs = (who: Who, what: What, body?: unknown) => Promise<[number, unknown]>;

/** What the copy's updates touch. */
interface TouchedByUpdates {
  readonly updater: FakeUpdater;
  readonly releases: FakeReleases;
  readonly channels: KeptChannel;
  readonly switches: KeptNightSwitch;
}

/** The copy two companies share: its app and requests to it, its workspaces and members, Acme's settings, what its updates touch. */
export interface SharedCopy extends TouchedByUpdates {
  readonly app: ReturnType<typeof makeApp>;
  readonly send: SendAs;
  /** The calls of an agent that holds this workspace's key. */
  readonly agentOf: (workspace: 'acme' | 'lumen') => Fetch;
  /** The calls of an agent that holds this key. */
  readonly agentWith: (key: string) => Fetch;
  /** The lines the changes of the agent keys left in the histories, each with its workspace's id and by whom. */
  readonly keyLines: () => string[];
  readonly store: MemoryWorkspaces;
  readonly members: MemoryMembers;
  readonly settings: SettingsStore;
  readonly identities: MemoryIdentities;
  readonly first: CopyWorkspace;
  /** The second it is for every workspace held, which a test may move. */
  readonly moment: StoppedMoment;
}

/** Acme as Nadia owns it, or as another does once the store names them. */
export function makeAcme(owner = 'nadia'): Workspace {
  return makeKeptWorkspace({
    settings: makeWorkspaceSettings({ team: makeSeedTeam(), owner: makeEmail(owner) }),
  });
}

/** Lumen Works, Lee's, with nobody else in it. */
function makeLumen(): Workspace {
  const settings = makeWorkspaceSettings({ owner: makeEmail('lee') });
  return { ...makeKeptWorkspace({ name: 'Lumen Works', settings }), id: 'lumen-1', address: 'lumen' };
}

/** An administrator of a workspace: a manager who edits its settings too. */
export function makeAdministrator(name: Who): WorkspaceMember {
  const access = { areas: { settings: 'edit' } } as const;
  return workspaceMember({ email: makeEmail(name), person: null, role: 'manager', access });
}

/** The lines written from now on into the histories of this store's workspaces, each with the workspace and by whom. */
export function linesWritten(store: MemoryWorkspaces): readonly string[] {
  const [lines, change] = [[] as string[], store.change.bind(store)];
  store.change = (id, changing) =>
    change(id, (kept) => {
      const changed = changing(kept);
      const line = changed?.entry;
      if (line) lines.push(`${changed.workspace.name}, ${line.by}: ${line.summary}`);
      return changed;
    });
  return lines;
}

/** The sign-in server where each of them has a live session, `<name>-1`. */
function everyoneSignedIn(): MemoryIdentities {
  const identities = new MemoryIdentities();
  for (const name of ['nadia', 'omar', 'dana', 'lee', 'ola'] satisfies Who[]) {
    identities.live.set(`${name}-1`, makeSignedIn({ id: name, email: makeEmail(name), name }));
  }
  return identities;
}

/** Requests to this app at this host by each of them, signed in. */
function sendingTo(app: ReturnType<typeof makeApp>, host: string): SendAs {
  return async (who, [method, path, open], body) => {
    const text = body === undefined ? null : JSON.stringify(body);
    const length = text === null ? {} : { 'Content-Type': 'application/json', 'Content-Length': String(text.length) };
    const asked = open === undefined ? '' : `; vikha_workspace=${open}`;
    const headers = { Host: host, Cookie: `vikha_access=${who}-1${asked}`, ...length };
    const answer = await app.fetch(new Request(`https://${host}${path}`, { method, headers, body: text }));
    return [answer.status, await answer.json()];
  };
}

/** The calls of whoever holds this agent key, whatever credential they come with. */
function holdingKey(app: ReturnType<typeof makeApp>, key: string): Fetch {
  return async (request) => {
    const headers = new Headers(request.headers);
    headers.set('Authorization', `Bearer ${key}`);
    return app.fetch(new Request(request, { headers }));
  };
}

/** Each workspace's agent key, `<address>-k3y` at first. */
interface KeysOfAll {
  readonly of: (workspace: CopyWorkspace) => MemoryAgentKeys;
  /** The id of the workspace that keeps the digest. */
  readonly keeping: (digest: string) => string | null;
  readonly lines: SharedCopy['keyLines'];
}

/** The agent keys of the workspaces the copy starts with. */
function keysOfAll(): KeysOfAll {
  const all = new Map([
    ['workspace-1', new MemoryAgentKeys(keyDigest('acme-k3y'))],
    ['lumen-1', new MemoryAgentKeys(keyDigest('lumen-k3y'))],
  ]);
  return {
    of: (workspace) => all.get(workspace.held()?.id ?? '') ?? new MemoryAgentKeys(),
    keeping: (digest) => [...all].find(([, keys]) => keys.digestKept === digest)?.[0] ?? null,
    lines: () => [...all].flatMap(([id, { log }]) => log.map(({ by, summary }) => `${id}, ${by}: ${summary}`)),
  };
}

/** Everyone signed in already, at the door of a copy whose first workspace is this one. */
function signedInto(copy: SharedCopy['first']): Pick<SharedCopy, 'identities'> & Pick<Services, 'signIn'> {
  const identities = everyoneSignedIn();
  const door = doorOf(copy, { ...NOBODY, belongs: () => Promise.resolve(true) });
  return { identities, signIn: new SignInService(identities, new CountingSecrets(), door) };
}

/** The copy's updates as this build runs, over an updater, releases and switches that a test reads. */
function updatesTouching(): Pick<Services, 'updates'> & { readonly touched: TouchedByUpdates } {
  const [updater, releases] = [new FakeUpdater(), new FakeReleases()];
  const [channels, switches] = [new KeptChannel(), new KeptNightSwitch()];
  const updates = new UpdateService(RUNNING, releases, buttonOf(updater, { channels, switches }));
  return { updates, touched: { updater, releases, channels, switches } };
}

/** The copy answering this host, every workspace with these services: on a server unless the host is local. */
export async function sharedCopy(host = SERVER, shared: Partial<Services> = {}): Promise<SharedCopy> {
  const store = new MemoryWorkspaces(makeAcme());
  store.beside.push(makeLumen());
  const { workspaces, first } = await openNamedCopy(store);
  const { members } = first;
  await members.keep('workspace-1', { member: makeAdministrator('omar'), by: makeEmail('nadia'), note: '' });
  const { identities, signIn } = signedInto(first.copy);
  const { updates, touched } = updatesTouching();
  const [root, reports] = [folder(), new KeptReports()];
  const keys = keysOfAll();
  const over = async (workspace: CopyWorkspace): Promise<Services> => {
    const team = new TeamAccess(workspace, first.members);
    const own = {
      workspace,
      team,
      ...keyServed(workspace, keys.of(workspace), team),
      calendar: calendarOver(workspace, reports),
    };
    return { ...(await services(root, reports)), ...own, updates, signIn, ...shared };
  };
  const acme = await over(workspaces.first());
  const forPerson = async (email: string, asked: string | null): Promise<Services> => {
    const held = await workspaces.forPerson(email, asked);
    return held === workspaces.first() ? acme : over(held);
  };
  const of = async (id: string): Promise<Services | null> => {
    const held = await workspaces.of(id);
    return held === null ? null : over(held);
  };
  const forKey = async (digest: string): Promise<Services | null> => of(keys.keeping(digest) ?? '');
  const served = { ...oneWorkspace(acme), forPerson, of, forKey, switcher: new WorkspaceSwitcher(workspaces) };
  const app = makeApp(acme, { static: root, hosts: new Set([host]) }, served);
  const agentWith = (key: string): Fetch => holdingKey(app, key);
  const agentOf = (workspace: 'acme' | 'lumen'): Fetch => agentWith(`${workspace}-k3y`);
  const held = { store, members, settings: acme.settings, first: first.copy, moment: first.moment };
  return { app, send: sendingTo(app, host), agentOf, agentWith, identities, keyLines: keys.lines, ...held, ...touched };
}
