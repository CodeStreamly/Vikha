// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The copy's workspaces as the server serves them: each one's services over its own parts and stores, beside what
 * the copy shares; sign-in over the sign-in server the environment names, else the copy's own client.
 *
 * @remarks
 * Built by the composition root (`wiring.ts`). Each workspace's settings, agent key and agents' access are its own
 * stores, over the workspace it holds at each moment, so the copy's first follows a demo made after a delete. The
 * copy's task copies sit one folder per workspace; the one a copy kept before that is moved into its first's at the
 * start.
 */
import type { WorkspaceMember } from '@vikha/domain';
import type { Kysely } from 'kysely';
import type { AgentWorkspaces, CredentialKind } from './application/accessPorts.ts';
import { agentAccessOver } from './application/connections.ts';
import { ChangesService } from './application/changes.ts';
import { CopyWorkspaces } from './application/copyWorkspaces.ts';
import { EntryService, type NamedCopy } from './application/entry.ts';
import { planEventsOver } from './application/planEvents.ts';
import type { OwnSignIn } from './application/ownSignIn.ts';
import type { ChangeFeed, ErrorReporter, Identities, SettingsStore } from './application/ports.ts';
import { doorOf, SignInService } from './application/signIn.ts';
import { WorkspaceSwitcher } from './application/switcher.ts';
import type { Door } from './application/signInPorts.ts';
import { TeamAccess } from './application/teamAccess.ts';
import { TrackerMatchService } from './application/trackerMatch.ts';
import type { Parts } from './application/copyParts.ts';
import { CopyWorkspace } from './application/workspace.ts';
import { returnAddresses } from './domain/copyAddress.ts';
import type { Workspace } from './domain/workspace.ts';
import { portOf, sealerOf, settle, value, type Env } from './environment.ts';
import { DbBelonging } from './infrastructure/database/belonging.ts';
import { DbEnteredNames } from './infrastructure/database/enteredNames.ts';
import { DbMembers } from './infrastructure/database/members.ts';
import { scopeFor } from './infrastructure/database/queries.ts';
import type { Database } from './infrastructure/database/schema.ts';
import { workspaceStores } from './infrastructure/database/stores.ts';
import { STUDIO } from './infrastructure/demo/content.ts';
import { ownSignInOver } from './infrastructure/ownSignIn.ts';
import { NodeSecrets, SystemMoment } from './infrastructure/secrets.ts';
import { SupabaseIdentities, type SupabaseAuth } from './infrastructure/supabase/identities.ts';
import { WorkspaceFolders } from './infrastructure/workspaceFolders.ts';
import type { Services, ServedWorkspaces } from './interface/services.ts';
import { logLine } from './interface/log.ts';
import { partsFor, tasksRoot } from './parts.ts';

/** What every workspace's services share: the product's version and build, the rates, the updates, the reporter. */
export type CopyWide = Pick<Services, 'version' | 'build' | 'rates' | 'updates' | 'reporter' | 'names' | 'moment'>;

/** Where the sign-in server is, by the environment; null when it names none. */
export function signInAuth(env: Env): SupabaseAuth | null {
  const browser = value(env, 'VIKHA_SIGN_IN_URL');
  if (browser === '') return null;
  const ways = value(env, 'VIKHA_SIGN_IN_WAYS')
    .split(',')
    .map((way) => way.trim());
  const server = value(env, 'VIKHA_SIGN_IN_SERVER_URL', browser);
  return { browser, server, key: value(env, 'VIKHA_SIGN_IN_KEY'), ways: ways.filter((way) => way !== '') };
}

/** The host names the copy answers besides its own machine's (`ALLOWED_HOSTS`), in lower case. */
export function hostsOf(env: Env): string[] {
  const hosts = value(env, 'ALLOWED_HOSTS').split(',');
  return hosts.map((host) => host.trim().toLowerCase()).filter((host) => host !== '');
}

/** Signing in with the client the copy keeps of its own, on its machine at `VIKHA_PORT` (the port it listens on by default). */
export function ownSignIn(env: Env, db: Kysely<Database>, reporter: ErrorReporter): Promise<OwnSignIn> {
  const addresses = returnAddresses(hostsOf(env), value(env, 'VIKHA_PORT', String(portOf(env))));
  return ownSignInOver(db, { sealer: sealerOf(env), reporter, addresses });
}

/**
 * Sign-in over the sign-in server the environment names, else over the copy's own client; null, and the copy served on
 * its own host names only, without either.
 */
export function signInFor(env: Env, door: Door, own: Identities | null = null): SignInService | null {
  const auth = signInAuth(env);
  const identities = auth === null ? own : new SupabaseIdentities(auth);
  return identities === null ? null : new SignInService(identities, new NodeSecrets(), door);
}

/** A workspace's own stores: its settings, its agent key, and its agents' access with its use cases. */
type Own = Pick<Services, 'settings' | 'agentKeys' | 'access' | 'tokens' | 'connections'>;

/** The stores of the workspace with this id (none: an empty copy). */
function ownOf(db: Kysely<Database>, id: string | null): Own {
  const { settings, agentKeys, access: store } = workspaceStores(db, scopeFor(id));
  return { settings, agentKeys, ...agentAccessOver({ store, secrets: new NodeSecrets(), moment: new SystemMoment() }) };
}

/**
 * The stores of the workspace the copy's workspace holds at each call.
 *
 * @remarks
 * Made at each call: they keep no state but the database's, so the stores of a workspace held since are never missed.
 */
function heldOwn(db: Kysely<Database>, workspace: CopyWorkspace): () => Own {
  return () => ownOf(db, workspace.held()?.id ?? null);
}

/** The settings of the workspace the copy's workspace holds at each call. */
export function settingsOf(db: Kysely<Database>, workspace: CopyWorkspace): SettingsStore {
  const own = heldOwn(db, workspace);
  return { read: () => own().settings.read(), keep: (document, seen) => own().settings.keep(document, seen) };
}

/** What a workspace's services are built over: the environment, the database, what the copy shares, its names, its own sign-in. */
interface Around {
  readonly env: Env;
  readonly db: Kysely<Database>;
  readonly wide: CopyWide;
  readonly named: NamedCopy;
  readonly feed: ChangeFeed;
  readonly own: OwnSignIn;
}

/** The copy as entering by name meets it: the names kept in the database, and its workspaces (#379). */
export function namedOver(db: Kysely<Database>, workspaces: CopyWorkspaces): NamedCopy {
  return {
    names: new DbEnteredNames(db),
    belongs: (email) => workspaces.belongs(email),
    welcome: (newcomer) => workspaces.welcome(newcomer),
  };
}

/** The services of one of the copy's workspaces: its plan, money, procurements, stores, team and doors. */
export function servicesOf({ env, db, wide, named, feed, own: ownIn }: Around, workspace: CopyWorkspace): Services {
  const own = heldOwn(db, workspace);
  const settings = settingsOf(db, workspace);
  const team = new TeamAccess(workspace, new DbMembers(db));
  const plans = { last: () => workspace.parts().plans.last() };
  const door = doorOf(workspace, (email) => named.belongs(email));
  return {
    ...wide,
    get plan() {
      return workspace.parts().plans;
    },
    planEvents: planEventsOver(workspace, settings),
    changes: new ChangesService({ workspace, plans, settings, team, feed, secrets: new NodeSecrets() }),
    get money() {
      return workspace.parts().money;
    },
    get costs() {
      return workspace.parts().costs;
    },
    settings,
    agentKeys: { digest: () => own().agentKeys.digest(), keep: (digest) => own().agentKeys.keep(digest) },
    get access() {
      return own().access;
    },
    get tokens() {
      return own().tokens;
    },
    get connections() {
      return own().connections;
    },
    get signIn() {
      return signInFor(env, door, ownIn.identities());
    },
    team,
    entry: new EntryService(workspace, named),
    match: new TrackerMatchService(workspace),
    workspace,
  };
}

/**
 * The services of each workspace the copy serves, made for each request.
 *
 * @remarks
 * Services keep no state of their own (the workspace held, its parts and the database keep it), so the ones made for
 * one request act as any made for another.
 */
export class ServedCopy implements ServedWorkspaces {
  readonly #workspaces: CopyWorkspaces;
  readonly #make: (workspace: CopyWorkspace) => Services;
  readonly #agents: AgentWorkspaces;
  readonly switcher: WorkspaceSwitcher;

  /** Over these workspaces, each one's services made this way, and which of them each agent's credential is of. */
  constructor(workspaces: CopyWorkspaces, make: (workspace: CopyWorkspace) => Services, agents: AgentWorkspaces) {
    this.#workspaces = workspaces;
    this.#make = make;
    this.#agents = agents;
    this.switcher = new WorkspaceSwitcher(workspaces);
  }

  /** The services of the copy's first workspace. */
  first(): Services {
    return this.#make(this.#workspaces.first());
  }

  /** The services of the workspace a person's request is served from (`CopyWorkspaces.forPerson`). */
  async forPerson(email: string, asked: string | null): Promise<Services> {
    return this.#make(await this.#workspaces.forPerson(email, asked));
  }

  /** The services of the workspace the agent's credential is of; null when no workspace keeps it. */
  async forCredential(kind: CredentialKind, digest: string): Promise<Services | null> {
    return this.#of(await this.#agents.of(kind, digest));
  }

  /** The services of the workspace AI clients register in: the copy's first, else its oldest. */
  async registry(): Promise<Services> {
    const first = this.first();
    return first.workspace.isEmpty() ? ((await this.#of(await this.#agents.oldest())) ?? first) : first;
  }

  /** The services of the workspace with this id; null for none. */
  async #of(id: string | null): Promise<Services | null> {
    const held = id === null ? null : await this.#workspaces.of(id);
    return held === null ? null : this.#make(held);
  }
}

/**
 * The copy's workspaces over its database: its first settled at the start (`settle`), with the task copy an older copy
 * kept moved into its folder; the others opened as requests name them, the environment speaking for none of them.
 */
export async function copyOver(given: Env, db: Kysely<Database>): Promise<CopyWorkspaces> {
  const { store, workspace } = await settle(given, db);
  const folders = new WorkspaceFolders(tasksRoot(given));
  if (workspace !== null) folders.moveOldTasks(workspace.id);
  const ground = { env: given, db, store, folders };
  const belonging = new DbBelonging(db);
  const deps = {
    store,
    belonging,
    files: folders,
    demo: STUDIO,
    members: new DbMembers(db),
    partsOf: (held: Workspace | null) => partsFor({ ...ground, isFirst: true }, held),
    say: (line: string) => {
      logLine('info', line);
    },
  };
  const first = await CopyWorkspace.open(deps, workspace);
  const besideParts = (held: Workspace | null): Promise<Parts> => partsFor({ ...ground, isFirst: false }, held);
  const beside = { ...deps, partsOf: besideParts, isBeside: true };
  const open = (opened: Workspace | null): Promise<CopyWorkspace> => CopyWorkspace.open(beside, opened);
  const memberOf = (held: CopyWorkspace, email: string): Promise<WorkspaceMember | null> =>
    new TeamAccess(held, deps.members).memberOf(email);
  return new CopyWorkspaces(first, { store, belonging, open, memberOf });
}
