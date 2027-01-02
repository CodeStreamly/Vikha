// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A workspace: its name, what it connects to and the tokens it holds for that.
 *
 * @remarks
 * A copy holds one workspace or more, or none: a new install, or one whose workspaces were deleted. A person makes
 * another, empty, as its owner («Add» in the switcher, #245).
 * Its settings and tokens are kept in the database, the tokens encrypted; a value the copy's environment sets wins
 * over the kept one in a workspace drafted from the environment, and in no other.
 */
import {
  projectsText,
  type AccountCalendar,
  type TaskStatus,
  type TrackerProjects,
  type WorkspaceAi,
  type WorkspaceAutomation,
  type WorkspaceHolidays,
  type WorkspaceProblems,
} from '@vikha/domain';
import { cardOf, type Newcomer } from './newcomers.ts';
import { knownAs, type OwnedWorkspace, type OwnerAddresses } from './ownerAddresses.ts';
import type { OwnersPass } from './ownersPass.ts';
import { RefusedError } from './recording.ts';
import type { TeamToml } from './team.ts';

/**
 * Where a workspace came from: drafted from the copy's environment and team file, made as the demo, or made empty by
 * a person.
 */
type WorkspaceOrigin = 'environment' | 'demo' | 'made';

/** The tracker's fields the chart reads besides its standard ones, by the tracker's own field ids. */
export interface TrackerFields {
  /** The field that names an item's project. */
  readonly project: string;
  /** The field that holds an item's start date. */
  readonly start: string;
}

/**
 * What a project is in the workspace: a project of the tracker itself, or what one of its fields names on each task, by
 * the tracker's own field id.
 */
export type ProjectWay = { readonly by: 'own' } | { readonly by: 'field'; readonly field: string };

/**
 * What the settings say a project is: as a person said it for every project, or, `carried`, the field that told them
 * before a workspace read several, which tells those whose tasks carry it and leaves the others to Vikha.
 */
export type KeptWay = ProjectWay | { readonly by: 'carried'; readonly field: string };

/** Where the workspace's tasks come from: the tracker's site and projects, the account that reads it, the priorities page. */
export interface TrackerSettings {
  /** The tracker's site, without a slash at its end; empty when none is set. */
  readonly site: string;
  /** The projects the chart reads. */
  readonly projects: TrackerProjects;
  /** What a project is; when absent, Vikha tells it by what the tracker's tasks carry. */
  readonly way?: KeptWay | undefined;
  /** The account's email. */
  readonly email: string;
  /** The page whose table ranks the projects; empty when none. */
  readonly prioritiesPage: string;
  /** The fields the chart reads; when absent, the tracker's usual ones. */
  readonly fields?: TrackerFields | undefined;
  /** The tracker's status names as the chart's; when absent, the tracker's usual ones. */
  readonly statuses?: Readonly<Record<string, TaskStatus>> | undefined;
}

/** Who each person, by their email in lower case, said they are among the tracker's people; null: nobody (#274). */
export type TrackerMatches = Readonly<Record<string, string | null>>;

/** The team's calendar as an account connected it, without the key it is reached with ({@link WorkspaceSecrets}). */
export interface ConnectedCalendar {
  /** The account's address. */
  readonly account: string;
  /** The id of the copy's client the account let in: its key opens nothing through another. */
  readonly client: string;
  /** The account's calendars when it was connected. */
  readonly calendars: readonly AccountCalendar[];
  /** The id of the one chosen. */
  readonly id: string;
  /** Who connected it, by their email in lower case. */
  readonly by: string;
}

/** Where the team's time off comes from. */
interface TimeOffSettings {
  /** The calendar's id, read through its API once the PM has given consent; empty when none. */
  readonly calendarId: string;
  /** The calendar an account connected, read in place of it; absent while none is. */
  readonly connected?: ConnectedCalendar | undefined;
}

/** What a workspace connects to. */
export interface WorkspaceSettings {
  /** The task tracker. */
  readonly tracker: TrackerSettings;
  /** The time off calendar. */
  readonly timeOff: TimeOffSettings;
  /** The team: its people, their norms and the time zone; absent until it is moved in from the team file. */
  readonly team?: TeamToml | undefined;
  /** Where it came from; absent in one kept before this was recorded, which the environment drafted. */
  readonly origin?: WorkspaceOrigin | undefined;
  /** Its owner's email, lower case; absent until its first member signs in. */
  readonly owner?: string | undefined;
  /**
   * The address of its owner's account, lower case, where they entered it by a name; absent until they prove one.
   *
   * @invariant It is the account of the owner named beside it: whatever names another owner drops it.
   */
  readonly ownerAccount?: string | undefined;
  /** The address of a name given back to its owner by hand (`ownersAccount.ts`); absent while none is. */
  readonly ownerName?: string | undefined;
  /** Its owner's last pass of the test of the copy's sign-in, on a copy on its own machine; absent until they pass. */
  readonly signInPass?: OwnersPass | undefined;
  /** The day a demo was made, its invented work dated from it; absent in any other workspace. */
  readonly madeOn?: string | undefined;
  /** The last day a demo was caught up to, its studio's days up to it put in; absent in any other workspace. */
  readonly caughtUpTo?: string | undefined;
  /** The AI's settings; absent until they are first saved. */
  readonly ai?: WorkspaceAi | undefined;
  /** The automations; absent until they are first saved. */
  readonly automations?: readonly WorkspaceAutomation[] | undefined;
  /** Who each person said they are among the tracker's people (`trackerMatch.ts`); absent until someone says. */
  readonly matches?: TrackerMatches | undefined;
  /** Where a person's problems go; absent until the owner chooses, which sends them to Vikha's developers. */
  readonly problems?: WorkspaceProblems | undefined;
  /** Its country's public holidays and what it changed of them; absent until they are first saved. */
  readonly holidays?: WorkspaceHolidays | undefined;
  /** The icon as a picture's `data:` address; absent while it has none. */
  readonly logo?: string | undefined;
}

/** The tokens a workspace holds; an empty one is not set. */
export interface WorkspaceSecrets {
  /** The tracker account's API token. */
  readonly trackerToken: string;
  /** The time off calendar's secret address, when it is read without its API. */
  readonly timeOffAddress: string;
  /** The key of the account that connected the team's calendar; absent while none is connected. */
  readonly calendarKey?: string | undefined;
}

/** A workspace before it is kept. */
export interface WorkspaceDraft {
  /** Its name. */
  readonly name: string;
  /** What it connects to. */
  readonly settings: WorkspaceSettings;
  /** The tokens it holds. */
  readonly secrets: WorkspaceSecrets;
}

/** A kept workspace. */
export interface Workspace extends WorkspaceDraft {
  /** Its id. */
  readonly id: string;
  /** Its own part of its address, unique in the copy (`workspaceAddress.ts`). */
  readonly address: string;
}

/** What a person names a workspace they make: 1 to 200 characters, its ends trimmed. */
const NAME_LIMIT = 200;

/**
 * The name a person gave the workspace they make, its ends trimmed.
 *
 * @throws RefusedError when it is then empty or longer than {@link NAME_LIMIT}.
 */
export function givenName(text: string): string {
  const name = text.trim();
  if (name === '' || name.length > NAME_LIMIT) {
    throw new RefusedError(`A workspace's name is 1 to ${String(NAME_LIMIT)} characters`);
  }
  return name;
}

/**
 * An empty workspace a person makes, as its owner: connected to nothing, with them alone on its team.
 *
 * @throws RefusedError when the name is not one ({@link givenName}).
 */
export function madeDraft(made: { readonly maker: Newcomer; readonly name: string }): WorkspaceDraft {
  const [name, owner] = [givenName(made.name), made.maker.email.toLowerCase()];
  const team = { person: [cardOf(made.maker, owner)] };
  const tracker = { site: '', projects: [], email: '', prioritiesPage: '' };
  const settings = { tracker, timeOff: { calendarId: '' }, team, origin: 'made' as const, owner };
  return { name, settings, secrets: { trackerToken: '', timeOffAddress: '' } };
}

/** Only the workspace's owner may do this. */
export class NotOwnerError extends Error {
  /** The error's name, as reports show it. */
  override readonly name = 'NotOwnerError';
}

/** Where the workspace came from: the environment when its settings do not say. */
export function originOf(settings: WorkspaceSettings): WorkspaceOrigin {
  return settings.origin ?? 'environment';
}

/** Whether the email is the workspace's owner's, by their account too, its case ignored. */
function isOwnedBy(settings: OwnerAddresses, email: string): boolean {
  return settings.owner === knownAs(settings, email);
}

/** Whether a draft connects to anything: a tracker, a calendar, a token or a team. */
export function givesAnything(draft: WorkspaceDraft): boolean {
  const { tracker, timeOff, team } = draft.settings;
  const values = [
    tracker.site,
    projectsText(tracker.projects),
    tracker.email,
    tracker.prioritiesPage,
    timeOff.calendarId,
  ];
  const secrets = [draft.secrets.trackerToken, draft.secrets.timeOffAddress];
  return team !== undefined || [...values, ...secrets].some((value) => value !== '');
}

/** A person's role in the workspace: its owner, or a member of its team. */
export type WorkspaceRole = 'owner' | 'member';

/** The person's role in the workspace, by their email. */
export function roleIn(settings: OwnerAddresses, email: string): WorkspaceRole {
  return isOwnedBy(settings, email) ? 'owner' : 'member';
}

/** Who asks to delete a workspace: a person by their email, or whoever holds the workspace's agent key. */
export type Deleter = { readonly email: string } | 'copy key';

/** Whether the deleter is the workspace's owner: its agent key is, since only its owner can issue it. */
function ownsIt(settings: OwnerAddresses, by: Deleter): boolean {
  return by === 'copy key' || isOwnedBy(settings, by.email);
}

/**
 * Refuse deleting the workspace unless its owner asks and names it as it is called.
 *
 * @throws NotOwnerError when someone else asks; RefusedError when the name given is another.
 */
export function deletable(workspace: Omit<OwnedWorkspace, 'id'>, asked: { by: Deleter; name: string }): void {
  if (!ownsIt(workspace.settings, asked.by)) throw new NotOwnerError("Only the workspace's owner may delete it");
  if (asked.name.trim() !== workspace.name) {
    throw new RefusedError(`Type the workspace's name, ${workspace.name}, to delete it`);
  }
}
