// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the HTTP server answers with: the use cases, the settings, the product's version and build, the reporter.
 */
import type { AgentAccess } from '../application/access.ts';
import type { AgentKeyService } from '../application/agentKey.ts';
import type { AgentKeys } from '../application/agentKeyPorts.ts';
import type { BackupService } from '../application/backup.ts';
import type { ChangesService } from '../application/changes.ts';
import type { ServedParts } from '../application/copyParts.ts';
import type { ErrorReporter, Moment, SettingsStore } from '../application/ports.ts';
import type { RateService } from '../application/rates.ts';
import type { PlanEventsService } from '../application/planEvents.ts';
import type { PlanService } from '../application/refresh.ts';
import type { TokenService } from '../application/tokens.ts';
import type { Connections } from '../application/connections.ts';
import type { FileLinks } from '../application/fileLinks.ts';
import type { InvitationService } from '../application/invitations.ts';
import type { EntryService } from '../application/entry.ts';
import type { SignInService } from '../application/signIn.ts';
import type { SignInSetup } from '../application/signInSetup.ts';
import type { NameMarks } from '../application/signInPorts.ts';
import type { WorkspaceSwitcher } from '../application/switcher.ts';
import type { TeamAccess } from '../application/teamAccess.ts';
import type { TrackerCheck } from '../application/trackerCheck.ts';
import type { TrackerMatchService } from '../application/trackerMatch.ts';
import type { TrackerProjectsService } from '../application/trackerProjects.ts';
import type { UpdateService } from '../application/updates.ts';
import type { CopyWorkspace } from '../application/workspace.ts';
import type { Addressed } from '../application/workspacePorts.ts';

/** The use cases of the outside AI clients: how they are let in, and what they are given. */
export interface AgentAccessServed {
  /** Outside AI clients: registration, the request a person allows or cancels. */
  readonly access: AgentAccess;
  /** Outside AI clients' tokens: issued, refreshed, checked, over all of the copy's workspaces. */
  readonly tokens: TokenService;
  /** The connected AI clients: listed, given other rights, disconnected. */
  readonly connections: Connections;
  /** The links an agent is given to a file of the data, over all of the copy's workspaces. */
  readonly fileLinks: FileLinks;
}

/**
 * The use cases and stores of one workspace the routes call, its parts served as they are among them, the product's
 * version and build, and the reporter of what fails.
 */
export interface Services extends ServedParts, AgentAccessServed {
  readonly plan: PlanService;
  /** What happened in the plan since a follower's mark: the agents' events. */
  readonly planEvents: PlanEventsService;
  /** The marks of what a person may see, each time it changes: an open page's stream. */
  readonly changes: ChangesService;
  /** The product's version, from version.txt. */
  readonly version: string;
  /** The short commit the server was built from; empty when not built from one. */
  readonly build: string;
  readonly settings: SettingsStore;
  readonly rates: RateService;
  /** Versions and updates: the newest release, and the update Settings starts. */
  readonly updates: UpdateService;
  /** All of the copy's data saved to a file its owner keeps. */
  readonly backup: BackupService;
  /** Whether anybody a way of signing in vouches for comes into the copy and makes workspaces of their own (#394). */
  readonly isSignUpOpen: boolean;
  /** The account the environment names as the copy's owner, in lower case; null: whoever owns its first workspace is. */
  readonly namedOwner: string | null;
  readonly reporter: ErrorReporter;
  /** The workspace's agent key, which `/mcp` asks for. */
  readonly agentKeys: AgentKeys;
  /** The agent key in its owner's hands: issued, replaced, removed. */
  readonly agentKey: AgentKeyService;
  /**
   * Signing people in and out, as it is set up at each read; null while the copy has no sign-in and is served on its
   * own host names only.
   *
   * @remarks
   * It may change between two reads, so what decides a request reads what the request came with (`signInOf`).
   */
  readonly signIn: SignInService | null;
  /** Setting up the sign-in the copy keeps of its own; null where a sign-in server signs people in. */
  readonly signInSetup: SignInSetup | null;
  /** Entering by name and email, where sign-in is not set up. */
  readonly entry: EntryService;
  /** The copy's marks of the names its browsers keep, so a name holds only in the copy that took it. */
  readonly names: NameMarks;
  /** Now, which each request's sign-ins are kept and ordered by. */
  readonly moment: Moment;
  /** Who each person is in the workspace, and the changes to their access. */
  readonly team: TeamAccess;
  /** Inviting people into the workspace, and joining any of the copy's by a link. */
  readonly invitations: InvitationService;
  /** Who the person who entered is among the tracker's people. */
  readonly match: TrackerMatchService;
  /** The check of a tracker's connection before it is saved. */
  readonly tracker: TrackerCheck;
  /** The tracker's projects as one is picked for a new project. */
  readonly trackerProjects: TrackerProjectsService;
  /** The copy's workspace these are of: whether it holds one, and its delete. */
  readonly workspace: CopyWorkspace;
}

/** The services of each workspace the copy serves, as a request reaches them. */
export interface ServedWorkspaces {
  /** The services of the copy's first workspace: a request nobody signed in for, the background. */
  first(): Services;
  /**
   * The services of the workspace a person's request asks for (its id, null for none) when they are an active member
   * of it; else of their own first workspace, else of the copy's first.
   */
  forPerson(email: string, asked: string | null): Promise<Services>;
  /** The workspace at this address, one label of a host name; null when no workspace has it. */
  at(address: string): Promise<Addressed | null>;
  /** The workspace anybody came into last, else the oldest; null when the copy holds none. */
  enteredLast(): Promise<Addressed | null>;
  /** The services of the workspace with this id, whoever asks; null when there is none by it. */
  of(id: string): Promise<Services | null>;
  /**
   * The services of the workspace an agent key is of, by the SHA-256 it is kept as; null when none keeps it.
   *
   * @remarks
   * Whether the key still works is for those services to say.
   */
  forKey(digest: string): Promise<Services | null>;
  /**
   * The services of the workspace AI clients register in, before a person allows one in a workspace of theirs: the
   * copy's first, else its oldest.
   */
  registry(): Promise<Services>;
  /** The switcher over the copy's workspaces: the rows a browser's sign-ins list, a switch, a new workspace. */
  readonly switcher: WorkspaceSwitcher;
}

/** The one login and password asked before a whole copy. */
export interface Lock {
  readonly login: string;
  readonly password: string;
}

/**
 * The page's folder, the host names and patterns answered besides 127.0.0.1 and localhost (`domain/copyHosts.ts`), and
 * the lock on all of it; none when absent.
 */
export interface Site {
  readonly static: string;
  readonly hosts: ReadonlySet<string>;
  readonly lock?: Lock | null;
}

/** A site served to the world: whether it has a lock is said, never left out. */
export type ServedSite = Site & Required<Pick<Site, 'lock'>>;
