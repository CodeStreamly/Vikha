// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The copy's workspaces as the server serves them: each one's services over its own parts and stores, beside what
 * the copy shares, how it signs people in among it (`copySignIn.ts`).
 *
 * @remarks
 * Built by the composition root (`wiring.ts`). Each workspace's settings, agent key and agents' access are its own
 * stores, over the workspace it holds at each moment, so the copy's first follows one made after a delete. The
 * copy's task copies sit one folder per workspace; the one a copy kept before that is moved into its first's at the
 * start.
 */
import type { Kysely } from 'kysely';
import { AgentKeyService } from './application/agentKey.ts';
import type { AgentKeys } from './application/agentKeyPorts.ts';
import type { CalendarConnecting } from './application/calendarConnecting.ts';
import { agentAccessOver } from './application/connections.ts';
import { ChangesService } from './application/changes.ts';
import { CopyWorkspaces } from './application/copyWorkspaces.ts';
import { EntryService, type NamedCopy } from './application/entry.ts';
import { planEventsOver } from './application/planEvents.ts';
import { heldPeople } from './application/heldPeople.ts';
import type { OwnSignIn } from './application/ownSignIn.ts';
import type { ChangeFeed, ErrorReporter, PeopleStores, SettingsStore } from './application/ports.ts';
import { doorOf } from './application/signInDoor.ts';
import { TeamAccess } from './application/teamAccess.ts';
import { TrackerCheck } from './application/trackerCheck.ts';
import { TrackerMatchService } from './application/trackerMatch.ts';
import { heldParts, type Parts } from './application/copyParts.ts';
import { CopyWorkspace } from './application/workspace.ts';
import { WorkspaceCalendar } from './application/workspaceCalendar.ts';
import type { Workspace } from './domain/workspace.ts';
import { accountsOver, signInFor, signInNowOf } from './copySignIn.ts';
import { settle, type Env } from './environment.ts';
import { trackerAccounts } from './infrastructure/atlassian/sources.ts';
import { DbBelonging } from './infrastructure/database/belonging.ts';
import { DbEnteredNames } from './infrastructure/database/enteredNames.ts';
import { invitationsOver } from './infrastructure/database/invitations.ts';
import { DbMembers } from './infrastructure/database/members.ts';
import { scopeFor } from './infrastructure/database/queries.ts';
import type { Database } from './infrastructure/database/schema.ts';
import { DbAgentConnections } from './infrastructure/database/agentConnections.ts';
import { workspaceStores } from './infrastructure/database/stores.ts';
import { DbVisits } from './infrastructure/database/visits.ts';
import { STUDIO } from './infrastructure/demo/content.ts';
import { NodeSecrets, SystemMoment } from './infrastructure/secrets.ts';
import { WorkspaceFolders } from './infrastructure/workspaceFolders.ts';
import type { Services } from './interface/services.ts';
import { logLine } from './interface/log.ts';
import { partsFor, tasksRoot } from './parts.ts';

/** What every workspace's services share: the version and build, the rates, updates, reporter and sign-in's setup. */
export type CopyWide = Pick<
  Services,
  'version' | 'build' | 'rates' | 'updates' | 'reporter' | 'names' | 'moment' | 'signInSetup'
>;

/** A workspace's own stores: its settings, its agent key and its agents' access. */
type Own = ReturnType<typeof workspaceStores> & { readonly whole: DbAgentConnections };

/**
 * The stores of the workspace the copy's workspace holds at each call.
 *
 * @remarks
 * Made at each call: they keep no state but the database's, so the stores of a workspace held since are never missed.
 */
function heldOwn(db: Kysely<Database>, workspace: CopyWorkspace): () => Own {
  const whole = new DbAgentConnections(db);
  return () => ({ ...workspaceStores(db, scopeFor(workspace.held()?.id ?? null)), whole });
}

/** The settings of the workspace the copy's workspace holds at each call. */
function settingsOf(db: Kysely<Database>, workspace: CopyWorkspace): SettingsStore {
  const own = heldOwn(db, workspace);
  return { read: () => own().settings.read(), keep: (document, seen) => own().settings.keep(document, seen) };
}

/**
 * What a workspace's services are built over: the environment, the database, what the copy shares, its names, its own
 * sign-in, the calendars being connected.
 */
interface Around {
  readonly env: Env;
  readonly db: Kysely<Database>;
  readonly wide: CopyWide;
  readonly named: NamedCopy;
  readonly feed: ChangeFeed;
  readonly own: OwnSignIn;
  readonly connecting: CalendarConnecting;
}

/** The copy as entering by name meets it: the names kept in the database, and its workspaces (#379). */
export function namedOver(db: Kysely<Database>, workspaces: CopyWorkspaces): NamedCopy {
  return {
    names: new DbEnteredNames(db),
    belongs: (email) => workspaces.belongs(email),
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

/** The use cases of the agents' access to the workspace with these stores, over the copy's connections. */
function accessServed({ access: store, whole }: Own): Pick<Services, 'access' | 'tokens' | 'connections'> {
  return agentAccessOver({ store, whole, secrets: new NodeSecrets(), moment: new SystemMoment() });
}

/** Following what changes in the workspace, over its plan as last built and the connections it holds at each call. */
function followedOver(own: () => Own, followed: Followed): ChangesService {
  const { plans } = heldParts(followed.workspace);
  const connections = { list: () => accessServed(own()).connections.list() };
  return new ChangesService({ ...followed, plans, connections, secrets: new NodeSecrets() });
}

/** The services of a workspace that find what it holds at each call by themselves. */
type Following = Pick<
  Services,
  | 'planEvents'
  | 'changes'
  | 'settings'
  | 'agentKeys'
  | 'agentKey'
  | 'team'
  | 'invitations'
  | 'entry'
  | 'match'
  | 'tracker'
  | 'calendar'
  | 'workspace'
> &
  PeopleStores;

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
function followingOf({ env, db, named, feed, own: ownIn, connecting }: Around, workspace: CopyWorkspace): Following {
  const [own, settings] = [heldOwn(db, workspace), settingsOf(db, workspace)];
  const keys = keysOf(own);
  const team = new TeamAccess(workspace, new DbMembers(db), signInNowOf(env, ownIn));
  return {
    planEvents: planEventsOver(workspace, settings),
    changes: followedOver(own, { workspace, settings, team, agentKeys: keys, feed }),
    settings,
    agentKeys: keys,
    agentKey: new AgentKeyService({ keys, workspace, secrets: new NodeSecrets() }),
    team,
    invitations: invitationsOver(db, team),
    entry: new EntryService(workspace, named),
    match: new TrackerMatchService(workspace),
    tracker: new TrackerCheck(workspace, trackerAccounts()),
    calendar: new WorkspaceCalendar(workspace, connecting),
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
  const services: Services = {
    ...wide,
    ...following,
    ...parts(),
    ...access(),
    get signIn() {
      return signInFor(
        env,
        doorOf(workspace, { holdsNone: named.holdsNone, belongs: named.belongs, isInvited }),
        ownIn.identities(),
      );
    },
  };
  return Object.defineProperties(services, { ...gettersOf(parts), ...gettersOf(access) });
}

/** What the copy's workspaces share beside its database: its own sign-in client, and where failures are told. */
interface CopyHas {
  readonly own: OwnSignIn;
  readonly reporter: ErrorReporter;
}

/**
 * The copy's workspaces over its database: its first settled at the start (`settle`), with the task copy an older copy
 * kept moved into its folder; the others opened as requests name them, the environment speaking for none of them.
 */
export async function copyOver(given: Env, db: Kysely<Database>, { own, reporter }: CopyHas): Promise<CopyWorkspaces> {
  const { store, workspace } = await settle(given, db);
  const folders = new WorkspaceFolders(tasksRoot(given));
  if (workspace !== null) folders.moveOldTasks(workspace.id);
  const ground = { env: given, db, store, folders, accounts: accountsOver(given, own), reporter };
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
  const signInNow = signInNowOf(given, own);
  const teamOf = (held: CopyWorkspace): TeamAccess => new TeamAccess(held, deps.members, signInNow);
  return new CopyWorkspaces(first, { store, belonging, visits: new DbVisits(db), open, teamOf });
}
