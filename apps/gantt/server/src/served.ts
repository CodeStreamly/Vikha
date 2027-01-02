// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The copy's workspaces as the server serves them: each one's services over its own parts and stores, beside what
 * the copy shares, how it signs people in among it (`copySignIn.ts`).
 *
 * @remarks
 * Built by the composition root (`wiring.ts`). Each workspace's settings, agent key and agents' access are its own
 * stores, over the workspace it holds at each moment, so the copy's first follows one made after a delete.
 */
import type { Kysely } from 'kysely';
import { AgentKeyService } from './application/agentKey.ts';
import type { AgentKeys } from './application/agentKeyPorts.ts';
import { agentAccessOver } from './application/connections.ts';
import { ChangesService } from './application/changes.ts';
import type { CopyWorkspaces } from './application/copyWorkspaces.ts';
import { EntryService, type NamedCopy } from './application/entry.ts';
import { planEventsOver } from './application/planEvents.ts';
import { FileLinks } from './application/fileLinks.ts';
import { heldPeople } from './application/heldPeople.ts';
import type { OwnSignIn } from './application/ownSignIn.ts';
import type { ChangeFeed, PeopleStores, SettingsStore } from './application/ports.ts';
import { doorOf } from './application/signInDoor.ts';
import type { TeamAccess } from './application/teamAccess.ts';
import { trackerServed, type TrackerServed } from './application/trackerProjects.ts';
import { heldParts } from './application/copyParts.ts';
import type { CopyWorkspace } from './application/workspace.ts';
import { membersOf, signInFor, teamOver } from './copySignIn.ts';
import type { Env } from './environment.ts';
import { trackerAccounts } from './infrastructure/atlassian/sources.ts';
import { DbEnteredNames } from './infrastructure/database/enteredNames.ts';
import { DbFileLinks } from './infrastructure/database/fileLinks.ts';
import { invitationsOver } from './infrastructure/database/invitations.ts';
import { scopeFor } from './infrastructure/database/queries.ts';
import type { Database } from './infrastructure/database/schema.ts';
import { DbAgentConnections } from './infrastructure/database/agentConnections.ts';
import { workspaceStores } from './infrastructure/database/stores.ts';
import { NodeSecrets, SystemMoment } from './infrastructure/secrets.ts';
import type { AgentAccessServed, Services } from './interface/services.ts';

/** What every workspace's services share: the version and build, the rates, updates, reporter and sign-in's setup. */
export type CopyWide = Pick<
  Services,
  | ('version' | 'build' | 'isSignUpOpen' | 'namedOwner' | 'rates' | 'updates' | 'backup')
  | ('reporter' | 'names' | 'moment' | 'signInSetup')
>;

/** A workspace's own stores: its settings, its agent key and its agents' access; and the copy's links to a file. */
type Own = ReturnType<typeof workspaceStores> & { readonly whole: DbAgentConnections; readonly links: DbFileLinks };

/**
 * The stores of the workspace the copy's workspace holds at each call.
 *
 * @remarks
 * Made at each call: they keep no state but the database's, so the stores of a workspace held since are never missed.
 */
function heldOwn(db: Kysely<Database>, workspace: CopyWorkspace): () => Own {
  const [whole, links] = [new DbAgentConnections(db), new DbFileLinks(db)];
  return () => ({ ...workspaceStores(db, scopeFor(workspace.held()?.id ?? null)), whole, links });
}

/** The settings of the workspace the copy's workspace holds at each call. */
function settingsOf(db: Kysely<Database>, workspace: CopyWorkspace): SettingsStore {
  const own = heldOwn(db, workspace);
  return { read: () => own().settings.read(), keep: (document, seen) => own().settings.keep(document, seen) };
}

/**
 * What a workspace's services are built over: the environment, the database, what the copy shares, its names and its own
 * sign-in.
 */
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
    belongs: (email, at) => workspaces.belongs(email, at),
    isIn: (id, email) => workspaces.isIn(id, email),
    isShut: (email) => workspaces.isShut(email),
    claim: (email) => workspaces.claim(email),
    holdsNone: () => workspaces.holdsNone(),
  };
}

/** A workspace as following it needs it: held, its settings, team and agent key, and where its changes are told. */
interface Followed {
  readonly workspace: CopyWorkspace;
  readonly settings: SettingsStore;
  readonly team: TeamAccess;
  readonly agentKeys: AgentKeys;
  readonly feed: ChangeFeed;
}

/** The use cases of the agents' access to the workspace with these stores, over the copy's connections and links. */
function accessServed(own: Own): AgentAccessServed {
  const { access: store, whole, links } = own;
  const around = { secrets: new NodeSecrets(), moment: new SystemMoment() };
  return { ...agentAccessOver({ store, whole, ...around }), fileLinks: new FileLinks({ store: links, ...around }) };
}

/** Following what changes in the workspace, over its plan as last built and the connections it holds at each call. */
function followedOver(own: () => Own, followed: Followed): ChangesService {
  const { plans, clock } = heldParts(followed.workspace);
  const connections = { list: () => accessServed(own()).connections.list() };
  return new ChangesService({ ...followed, plans, clock, connections, secrets: new NodeSecrets() });
}

/** The services of a workspace that find what it holds at each call by themselves. */
type Following = Pick<
  Services,
  'planEvents' | 'changes' | 'settings' | 'agentKeys' | 'agentKey' | 'team' | 'invitations' | 'entry' | 'workspace'
> &
  PeopleStores &
  TrackerServed;

/** The agent key of the workspace held at each call. */
function keysOf(own: () => Own): AgentKeys {
  return {
    digest: () => own().agentKeys.digest(),
    kept: () => own().agentKeys.kept(),
    add: (digest, set) => own().agentKeys.add(digest, set),
    replace: (digest, set, seen) => own().agentKeys.replace(digest, set, seen),
    drop: (line, seen) => own().agentKeys.drop(line, seen),
  };
}

/** The services over the workspace and its own stores, each the same one whatever the workspace holds later. */
function followingOf(around: Around, workspace: CopyWorkspace): Following {
  const { env, db, wide, named, feed, own: ownIn } = around;
  const [own, settings] = [heldOwn(db, workspace), settingsOf(db, workspace)];
  const keys = keysOf(own);
  const team = teamOver(env, { own: ownIn, reporter: wide.reporter }, membersOf(db))(workspace);
  return {
    planEvents: planEventsOver(workspace, settings),
    changes: followedOver(own, { workspace, settings, team, agentKeys: keys, feed }),
    settings,
    agentKeys: keys,
    agentKey: new AgentKeyService({ keys, workspace, team, secrets: new NodeSecrets() }),
    team,
    invitations: invitationsOver(db, team),
    entry: new EntryService(workspace, named),
    ...trackerServed(workspace, { accounts: trackerAccounts(), reporter: wide.reporter }),
    ...heldPeople(workspace),
    workspace,
  };
}

/** The services that are parts of the workspace held now. */
function partsServed(
  workspace: CopyWorkspace,
): Pick<Services, 'plan' | 'money' | 'costs' | 'projects' | 'decisions' | 'profiles' | 'work' | 'tasks'> {
  const { plans: plan, money, costs, projects, decisions, profiles, work, tasks } = workspace.parts();
  return { plan, money, costs, projects, decisions, profiles, work, tasks };
}

/** A getter for each member of what `now` gives, which reads it from what `now` gives at that moment. */
function gettersOf(now: () => object): PropertyDescriptorMap {
  const getters = Object.keys(now()).map((name) => [name, { get: (): unknown => Reflect.get(now(), name) }] as const);
  return Object.fromEntries(getters);
}

/**
 * The services of one of the copy's workspaces: its plan, money, procurements, stores, team and doors.
 *
 * @invariant What changes with the workspace held is read at each use, never kept from when the services were made.
 */
export function servicesOf(around: Around, workspace: CopyWorkspace): Services {
  const { env, db, wide, named, own: ownIn } = around;
  const own = heldOwn(db, workspace);
  const [parts, access] = [() => partsServed(workspace), () => accessServed(own())];
  const following = followingOf(around, workspace);
  const isInvited = (email: string): Promise<boolean> => following.invitations.hasOpen(email);
  const { isSignUpOpen, namedOwner } = wide;
  const asked = { isSignUpOpen, namedOwner, holdsNone: named.holdsNone, belongs: named.belongs, isInvited };
  const services: Services = {
    ...wide,
    ...following,
    ...parts(),
    ...access(),
    get signIn() {
      return signInFor(env, doorOf(workspace, asked), ownIn.identities());
    },
  };
  return Object.defineProperties(services, { ...gettersOf(parts), ...gettersOf(access) });
}
