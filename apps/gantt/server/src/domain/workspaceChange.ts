// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A save of the workspace's settings from its window: the name, the icon, the address, the tracker and its token, the
 * calendar, the time zone, the public holidays, the AI, the automations and where problems go, made into the workspace
 * kept next.
 *
 * @remarks
 * In a workspace drafted from the copy's environment, a value the environment (or its team file, for the time zone)
 * sets wins over the kept one (`environment.ts`), so a save that changes it is refused, naming it, and the kept value
 * stays as it was. A token left empty keeps the one set, and only for the same tracker address and account. The AI's settings are kept, but it is not turned on here:
 * that takes the workspace's own key, checked and kept, which the server has no way to do yet. The team's people, the
 * source and the other connectors are not changed here.
 *
 * Every part but the automations is the whole workspace's. One who does not see every project sends those parts back as
 * the window shows them, and their save sets the automations alone.
 *
 * @security the workspace's settings - changed only by a person who sees every project, whatever their right to them
 *
 * @knownIssue scope - nothing runs the automations or the AI yet: their settings are kept and shown, and take effect
 * once the parts that run them exist. (#95, #164)
 */
import {
  askedOf,
  canonical,
  FIXED_PARTS,
  USUAL_AI,
  type Access,
  type FixedPart,
  type WorkspaceChange,
  type WorkspaceProblems,
} from '@vikha/domain';
import { withCalendar, type CalendarGrant } from './connectedCalendar.ts';
import { holidaysIn, holidaysSaved } from './holidaysSaved.ts';
import { asMeant, type SentChange } from './projectSent.ts';
import { RefusedError } from './recording.ts';
import { isProjectReached, OutOfReachError } from './seen.ts';
import { automationsAsked } from './settingsSeen.ts';
import { settingsRunning, type Fixed } from './settingsRunning.ts';
import { givenAddress } from './workspaceAddress.ts';
import {
  NotOwnerError,
  roleIn,
  type KeptWay,
  type TrackerSettings,
  type Workspace,
  type WorkspaceSettings,
} from './workspace.ts';

/** A change of the workspace: the one kept next, made from the one held and what the copy's environment sets. */
export type WorkspaceEdit = (held: Workspace, fixed: Fixed) => Workspace;

/** Whether the change connects a calendar, which is read in place of any other. */
function connectsCalendar({ teamCalendar }: WorkspaceChange): boolean {
  return teamCalendar !== null && teamCalendar !== 'off';
}

/** The parts the change asks to set otherwise than the environment sets them. */
export function touchedFixed(change: WorkspaceChange, fixed: Fixed): FixedPart[] {
  return FIXED_PARTS.filter((part) => {
    const asked = askedOf(change, part);
    const isAnother = asked !== null && asked !== fixed[part];
    return fixed[part] !== undefined && (isAnother || (part === 'calendar' && connectsCalendar(change)));
  });
}

/** The asked value, or the kept one where the environment sets the part. */
type Chosen = <Part>(part: FixedPart, asked: Part, kept: Part) => Part;

/**
 * What a project is after the change: as it was, unless the change names another field for it, which then tells it, or
 * takes the named one back, which leaves it to Vikha.
 */
function wayAfter({ tracker }: WorkspaceChange, { fields, way }: TrackerSettings): KeptWay | undefined {
  const field = tracker.fields?.project;
  if (field === fields?.project) return way;
  return field === undefined ? undefined : { by: 'field', field };
}

/** The tracker as the change sets it, its fields and statuses the tracker's usual ones when it names none. */
function trackerOf(change: WorkspaceChange, kept: TrackerSettings, chosen: Chosen): TrackerSettings {
  const [{ tracker }, way] = [change, wayAfter(change, kept)];
  return {
    site: chosen('site', tracker.site, kept.site),
    projects: chosen('project', tracker.projects, kept.projects),
    ...(way === undefined ? {} : { way }),
    email: chosen('email', tracker.email, kept.email),
    prioritiesPage: chosen('prioritiesPage', tracker.prioritiesPage, kept.prioritiesPage),
    ...(tracker.fields === null ? {} : { fields: tracker.fields }),
    ...(tracker.statuses === null ? {} : { statuses: tracker.statuses }),
  };
}

/** The settings as the change sets them; the rest (the team's people, the owner, where it came from) as kept. */
function settingsOf(change: WorkspaceChange, kept: WorkspaceSettings, fixed: Fixed): WorkspaceSettings {
  const chosen: Chosen = (part, asked, held) => (fixed[part] === undefined ? asked : held);
  const team = fixed.timezone === undefined ? { ...kept.team, timezone: change.timezone } : kept.team;
  return {
    ...kept,
    logo: change.logo ?? undefined,
    tracker: trackerOf(change, kept.tracker, chosen),
    timeOff: { ...kept.timeOff, calendarId: chosen('calendar', change.calendar, kept.timeOff.calendarId) },
    team,
    ...(change.ai === null ? {} : { ai: change.ai }),
    automations: change.automations,
    holidays: holidaysSaved(change.holidays, holidaysIn(kept.holidays)),
    problems: change.problems,
  };
}

/** The change with every part but its automations left as the window shows it: no token typed, no calendar chosen. */
function leftAsShown({ address, ai, automations }: WorkspaceChange, held: Workspace, fixed: Fixed): WorkspaceChange {
  const running = settingsRunning(held, fixed);
  return {
    ...running,
    ai: ai === null ? null : (running.ai ?? USUAL_AI),
    address: address === null ? null : held.address,
    token: null,
    teamCalendar: null,
    automations,
  };
}

/**
 * The workspace with the change's automations and the rest of it as held: all that one who does not see every project
 * sets.
 *
 * @throws OutOfReachError when the change does not leave the rest as the window shows it.
 */
function automationsSet(held: Workspace, change: WorkspaceChange, fixed: Fixed): Workspace {
  if (canonical(change) !== canonical(leftAsShown(change, held, fixed))) {
    throw new OutOfReachError("changes the workspace's settings");
  }
  return { ...held, settings: { ...held.settings, automations: change.automations } };
}

/** Whether the change turns the AI on in a workspace where it is off. */
function turnsAiOn(held: Workspace, change: WorkspaceChange): boolean {
  return change.ai?.on === true && held.settings.ai?.on !== true;
}

/**
 * Whether the change points time off at another calendar: the one read with the copy's own calendar key, so only the
 * workspace's owner may change it (#316).
 */
function movesTheCalendar(held: Workspace, change: WorkspaceChange, fixed: Fixed): boolean {
  return fixed.calendar === undefined && change.calendar !== held.settings.timeOff.calendarId;
}

/**
 * Whether the change sends a token already set to another tracker: a new address or account with no token typed for
 * it, or with the copy's environment's token, which goes only where the environment sends it.
 */
function movesTheToken(held: Workspace, change: WorkspaceChange, fixed: Fixed): boolean {
  const runsOn = (part: 'site' | 'email', value: string): string => fixed[part] ?? value;
  const { site, email } = held.settings.tracker;
  const isMoved =
    runsOn('site', change.tracker.site) !== runsOn('site', site) ||
    runsOn('email', change.tracker.email) !== runsOn('email', email);
  const isReused = fixed.token !== undefined || (change.token === null && held.secrets.trackerToken !== '');
  return isMoved && isReused;
}

/**
 * Refuse a change of what the copy's environment sets, naming the parts, and one that would send the token set to
 * another tracker or account.
 *
 * @throws RefusedError when the change does either.
 */
export function refuseTouched(held: Workspace, change: WorkspaceChange, fixed: Fixed): void {
  const touched = touchedFixed(change, fixed);
  if (touched.length > 0) {
    throw new RefusedError(`The copy's environment sets these settings; change them there: ${touched.join(', ')}`);
  }
  if (movesTheToken(held, change, fixed)) {
    throw new RefusedError(
      'A new tracker address or account takes its token typed again; the token set goes to no other place',
    );
  }
}

/**
 * The workspace as the change makes it.
 *
 * @throws RefusedError as {@link refuseTouched} does, when it turns the AI on, and when it adds a day off already.
 */
export function changedWorkspace(held: Workspace, change: WorkspaceChange, fixed: Fixed): Workspace {
  refuseTouched(held, change, fixed);
  if (turnsAiOn(held, change)) {
    throw new RefusedError("The AI is turned on with the workspace's own key, which Vikha does not keep yet");
  }
  const token = change.token === null || fixed.token !== undefined ? held.secrets.trackerToken : change.token;
  return {
    ...held,
    name: change.name,
    settings: settingsOf(change, held.settings, fixed),
    secrets: { ...held.secrets, trackerToken: token },
  };
}

/**
 * What one who saves the settings brings: the projects they see, and what an account they have just let in gave of its
 * calendars (null: none waits for the save).
 */
export interface SettingsSaver {
  readonly projects: Access['projects'];
  readonly given: CalendarGrant | null;
}

/**
 * A save from the workspace's settings window by the person with this email, in lower case, as an edit of the workspace;
 * the automations of a project they do not see stay as they were.
 *
 * @throws OutOfReachError when one who does not see every project changes an automation for every project, or anything
 * but the automations; NotOwnerError when someone but the owner points time off at another calendar or gives another
 * address; AddressTakenError when the address is kept for Vikha; RefusedError as {@link changedWorkspace} and
 * {@link withCalendar} do, and when the address may not be one.
 */
export function settingsSaved(sent: SentChange, by: string, { projects, given }: SettingsSaver): WorkspaceEdit {
  return (held, fixed) => {
    const automations = automationsAsked(sent.automations, held.settings.automations ?? [], projects);
    const change = { ...asMeant(sent, held, fixed), automations };
    if (!isProjectReached(projects, null)) return automationsSet(held, change, fixed);
    if (movesTheCalendar(held, change, fixed) && roleIn(held.settings, by) !== 'owner') {
      throw new NotOwnerError("Only the workspace's owner changes the calendar time off is read from");
    }
    const address = addressAfter(held, sent.address, by);
    const changed = { ...changedWorkspace(held, change, fixed), address };
    return withCalendar(changed, sent.teamCalendar, { by, given });
  };
}

/**
 * The address the workspace has after the change asked by the person with this email.
 *
 * @throws NotOwnerError when someone but the owner gives another; RefusedError when it may not be one; AddressTakenError
 * when it is kept for Vikha itself.
 */
function addressAfter(held: Workspace, asked: string | null, by: string): string {
  if (asked === null || asked === held.address) return held.address;
  if (roleIn(held.settings, by) !== 'owner') throw new NotOwnerError("Only the workspace's owner changes its address");
  return givenAddress(asked);
}

/** Where problems go set to this choice, as an edit of the workspace; the rest of it as held. */
export function problemsChosen(problems: WorkspaceProblems): WorkspaceEdit {
  return (held) => ({ ...held, settings: { ...held.settings, problems } });
}
