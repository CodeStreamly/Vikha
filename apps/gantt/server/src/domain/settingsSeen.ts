// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace's settings as a person may see them, and a save by one who sees a part of them.
 *
 * @remarks
 * The shared settings name projects (their order, the ones switched off, their deadlines' mode) and people (their
 * order, the ones switched off, their hours a month). One gets the entries of the projects they see and of the people
 * whose records they are sent, whatever projects they see; a person's hours are the load area's, and their own. Every
 * other setting is everyone's. An automation for a project is seen with that project, one for every project by all. What is
 * everyone's or for every project is read by all and changed only by a person who sees every project.
 *
 * @security everyone in the workspace - what is left out is never lost or set by a save: it stays as it was kept
 */
import {
  canonical,
  type Access,
  type GanttPerson,
  type Settings,
  type SettingValue,
  type WorkspaceAutomation,
} from '@vikha/domain';
import { isProjectReached, type Viewer } from './seen.ts';
import { refuseUnlessAllSeen } from './wholeWorkspace.ts';

/** Whose an entry of a setting is: a project's, a person's, or a person's with how long they work. */
type Owned = 'project' | 'person' | 'hours';

/** The settings whose entries are each of one project or person: a list of ids, or values by id. */
const OWNED: ReadonlyMap<string, Owned> = new Map([
  ['hiddenProjects', 'project'],
  ['priorities', 'project'],
  ['deadlines', 'project'],
  ['hiddenPeople', 'person'],
  ['peopleOrder', 'person'],
  ['people', 'hours'],
]);

/** Whether the entry of this id is seen. */
type Sight = (owned: Owned, id: string) => boolean;

/** What this person sees of the settings, these being the people whose records they are sent. */
export function sightOf({ access, person }: Viewer, reached: readonly Pick<GanttPerson, 'id'>[]): Sight {
  const people = new Set(reached.map(({ id }) => id));
  const isPersonSeen = (id: string): boolean => people.has(id) || id === person;
  return (owned, id) => {
    if (owned === 'project') return isProjectReached(access.projects, id);
    return isPersonSeen(id) && (owned === 'person' || access.areas.load !== 'none' || id === person);
  };
}

/** Whether the value is values by id. */
function isById(value: SettingValue): value is Settings {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The value with only the entries of these ids; one that holds no entries as it is. */
function entriesOf(value: SettingValue, isKept: (id: string) => boolean): SettingValue {
  if (Array.isArray(value)) return value.filter((id) => typeof id === 'string' && isKept(id));
  if (!isById(value)) return value;
  return Object.fromEntries(Object.entries(value).filter(([id]) => isKept(id)));
}

/** The settings with only the entries this keeps, by whose each is. */
function narrowed(settings: Settings, isKept: Sight): Settings {
  const parts = Object.entries(settings).map(([key, value]): [string, SettingValue] => {
    const owned = OWNED.get(key);
    return [key, owned === undefined ? value : entriesOf(value, (id) => isKept(owned, id))];
  });
  return Object.fromEntries(parts);
}

/** The shared settings as one with this sight sees them. */
export function settingsSeen(settings: Settings, sight: Sight): Settings {
  return narrowed(settings, sight);
}

/** The ids the value holds an entry of; none in one that holds no entries. */
function idsIn(value: SettingValue): readonly unknown[] {
  if (Array.isArray(value)) return value;
  return isById(value) ? Object.keys(value) : [];
}

/**
 * A setting sent, then the entries kept of it that the save does not see (`unseen`).
 *
 * @remarks
 * Sent as another kind than it is kept as, the two cannot be joined: the entries not seen stay alone, and what was sent
 * stands only where there are none.
 */
function joined(sent: SettingValue | undefined, unseen: SettingValue): SettingValue {
  if (sent === undefined) return unseen;
  if (Array.isArray(sent) && Array.isArray(unseen)) return [...sent, ...unseen];
  if (isById(sent) && isById(unseen)) return { ...sent, ...unseen };
  return idsIn(unseen).length > 0 ? unseen : sent;
}

/** The settings a save asks for, by one with this sight: the entries they do not see stay as kept, whatever is sent. */
export function settingsAsked(asked: Settings, kept: Settings, sight: Sight): Settings {
  const unseen = narrowed(kept, (owned, id) => !sight(owned, id));
  const left = Object.entries(unseen).filter(([key]) => OWNED.has(key));
  const seen = narrowed(asked, sight);
  return { ...seen, ...Object.fromEntries(left.map(([key, value]) => [key, joined(seen[key], value)])) };
}

/** The settings that are everyone's. */
function everyones(settings: Settings): Settings {
  const parts = Object.entries(settings).filter(([key]) => !OWNED.has(key));
  return Object.fromEntries(parts);
}

/**
 * The settings a save asks for, by one who does not see every project: everyone's are the kept ones alone, each as it
 * was sent, or as kept when it was left out.
 *
 * @remarks
 * The page sends the value it shows for a setting nobody keeps yet beside every change, so one sent and not kept is no
 * change of theirs: it is not in what they ask for.
 */
export function everyonesAsked(asked: Settings, kept: Settings): Settings {
  const held = everyones(kept);
  const sent = Object.entries(asked).filter(([key]) => OWNED.has(key) || Object.hasOwn(held, key));
  return { ...held, ...Object.fromEntries(sent) };
}

/** Whether these settings hold everyone's just as the kept ones do, in any order. */
export function isEveryonesLeft(kept: Settings, asked: Settings): boolean {
  return canonical(everyones(kept)) === canonical(everyones(asked));
}

/** Whether one seeing these projects sees the automation: one for every project, or for one of theirs. */
function isAutomationSeen(projects: Access['projects'], { project }: WorkspaceAutomation): boolean {
  return project === null || isProjectReached(projects, project);
}

/** The automations one seeing these projects sees. */
export function automationsSeen(
  automations: readonly WorkspaceAutomation[],
  projects: Access['projects'],
): WorkspaceAutomation[] {
  return automations.filter((one) => isAutomationSeen(projects, one));
}

/** The automations for every project, as text to compare: the same ones in the same order read alike. */
function everyProjects(automations: readonly WorkspaceAutomation[]): string {
  return canonical(automations.filter(({ project }) => project === null));
}

/**
 * The automations a save asks for, by one seeing these projects: the ones they do not see stay as kept, after them.
 *
 * @throws OutOfReachError when one who does not see every project sends those for every project otherwise than kept.
 */
export function automationsAsked(
  asked: readonly WorkspaceAutomation[],
  kept: readonly WorkspaceAutomation[],
  projects: Access['projects'],
): WorkspaceAutomation[] {
  if (everyProjects(asked) !== everyProjects(kept)) {
    refuseUnlessAllSeen(projects, 'changes an automation for every project');
  }
  return [...automationsSeen(asked, projects), ...kept.filter((one) => !isAutomationSeen(projects, one))];
}
