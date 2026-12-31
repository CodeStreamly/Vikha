// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The copy's environment and its workspace's settings: a copy that never had a workspace drafts its first from the
 * environment and the team file, and the kept one fills what the environment leaves unset.
 *
 * @remarks
 * The environment's names for a workspace's settings stay as they were before the settings moved into the database
 * (`wiring.ts` lists them), so a copy upgrades without retyping anything and a value set there still wins, in a
 * workspace drafted from it and in no other: a demo workspace never reads a connector or the team file.
 */
import { projectsIn, projectsText, type FixedPart } from '@vikha/domain';
import type { TaskSource, TeamSource } from './application/ports.ts';
import { teamFrom, type TeamToml } from './domain/team.ts';
import { givesAnything, originOf, type Workspace, type WorkspaceDraft } from './domain/workspace.ts';
import type { Fixed } from './domain/settingsRunning.ts';
import type { TrackerRead } from './domain/trackerRead.ts';
import type { Kysely } from 'kysely';
import { TRACKER_NAME } from './infrastructure/atlassian/mirror.ts';
import { shapeOf, USUAL_SHAPE, type TrackerShape } from './infrastructure/atlassian/shape.ts';
import type { Database } from './infrastructure/database/schema.ts';
import { DbTeam } from './infrastructure/database/team.ts';
import { DbWorkspaces } from './infrastructure/database/workspaces.ts';
import { DemoTracker } from './infrastructure/demo/tracker.ts';
import { FileFirstTeam, type FiledTeam } from './infrastructure/fileFirstTeam.ts';
import { TomlTeamFile } from './infrastructure/files.ts';
import { copyKey, Sealer } from './infrastructure/sealing.ts';
import type { TrackerAccount } from './infrastructure/atlassian/sources.ts';

/** The environment the server reads. */
export type Env = Readonly<Record<string, string | undefined>>;

/** Where the copy's files are when the environment names no other place (the image's mounts). */
export const DEFAULT_PLACES = {
  data: '/data',
  team: '/team/config.toml',
  payments: '/finance/payments.json',
} as const;

/** The folder under which each workspace keeps its task copy: `CACHE_DIR`/jira. */
export function tasksRoot(env: Env): string {
  return `${value(env, 'CACHE_DIR', DEFAULT_PLACES.data)}/jira`;
}

/** The name a workspace gets when the environment drafts it. */
const DRAFTED_NAME = 'Workspace';

/** The variable's value, or the default when it is unset or empty. */
export function value(env: Env, name: string, otherwise = ''): string {
  const given = env[name];
  return given === undefined || given === '' ? otherwise : given;
}

/** The port the server listens on: `PORT`, else 8080. */
export function portOf(env: Env): number {
  return Number(value(env, 'PORT', '8080'));
}

/** The tracker's account email, by its name or its older one. */
function emailIn(env: Env, otherwise = ''): string {
  return value(env, 'ATLASSIAN_EMAIL', value(env, 'CONFLUENCE_EMAIL', otherwise));
}

/** The tracker's token, by its name or its older one. */
function tokenIn(env: Env, otherwise = ''): string {
  return value(env, 'ATLASSIAN_API_TOKEN', value(env, 'CONFLUENCE_TOKEN', otherwise));
}

/** The tracker's site, without a slash at its end. */
export function siteOf(env: Env): string {
  return value(env, 'ATLASSIAN_SITE').replace(/\/+$/u, '');
}

/** The tracker's projects as their text (`projectsText`): the keys between the commas of `JIRA_PROJECT`, else these. */
function projectsNamed(env: Env, otherwise = ''): string {
  const given = projectsText(projectsIn(value(env, 'JIRA_PROJECT')));
  return given === '' ? otherwise : given;
}

/** The tracker's account and the projects chosen, none too, or null when its site, email or token is missing. */
export function accountOf(env: Env): TrackerAccount | null {
  const [email, token, site] = [emailIn(env), tokenIn(env), siteOf(env)];
  return [email, token, site].includes('') ? null : { site, email, token, projects: projectsIn(projectsNamed(env)) };
}

/** Where a task opens in the tracker: its site's `/browse/` address, empty while no account of one is connected. */
export function browseBase(account: TrackerAccount | null): string {
  return account === null ? '' : `${account.site}/browse/`;
}

/** The name of the tracker the tasks are pulled from: Jira's when a project of it is read or the demo stands in for it; null for none. */
export function trackerOf(env: Env, tasks: TaskSource): string | null {
  const isRead = (accountOf(env)?.projects.length ?? 0) > 0;
  return isRead || tasks instanceof DemoTracker ? TRACKER_NAME : null;
}

/** The tracker's site and the projects of it that are connected, whether or not an account reads them. */
export function connectedIn(env: Env): TrackerRead {
  return { site: siteOf(env), projects: projectsIn(projectsNamed(env)) };
}

/** The first workspace as the environment sets it today. */
export function draftOf(env: Env): WorkspaceDraft {
  const tracker = {
    site: siteOf(env),
    projects: projectsIn(projectsNamed(env)),
    email: emailIn(env),
    prioritiesPage: value(env, 'PRIORITIES_PAGE_ID'),
    ...USUAL_SHAPE,
  };
  const timeOff = { calendarId: value(env, 'TIME_OFF_CALENDAR_ID') };
  const secrets = { trackerToken: tokenIn(env), timeOffAddress: value(env, 'TIME_OFF_ICS_URL') };
  return { name: DRAFTED_NAME, settings: { tracker, timeOff }, secrets };
}

/** The environment with the workspace's settings wherever it leaves them unset; a value it sets wins. */
export function envWith(env: Env, workspace: Workspace): Env {
  const { tracker, timeOff } = workspace.settings;
  const { trackerToken, timeOffAddress } = workspace.secrets;
  return {
    ...env,
    ATLASSIAN_SITE: value(env, 'ATLASSIAN_SITE', tracker.site),
    JIRA_PROJECT: projectsNamed(env, projectsText(tracker.projects)),
    ATLASSIAN_EMAIL: emailIn(env, tracker.email),
    ATLASSIAN_API_TOKEN: tokenIn(env, trackerToken),
    PRIORITIES_PAGE_ID: value(env, 'PRIORITIES_PAGE_ID', tracker.prioritiesPage),
    TIME_OFF_CALENDAR_ID: value(env, 'TIME_OFF_CALENDAR_ID', timeOff.calendarId),
    TIME_OFF_ICS_URL: value(env, 'TIME_OFF_ICS_URL', timeOffAddress),
  };
}

/** The environment's names of a workspace's settings: they speak for a workspace drafted from the environment only. */
const WORKSPACE_NAMES: readonly string[] = [
  'ATLASSIAN_SITE',
  'JIRA_PROJECT',
  'ATLASSIAN_EMAIL',
  'ATLASSIAN_API_TOKEN',
  'CONFLUENCE_EMAIL',
  'CONFLUENCE_TOKEN',
  'PRIORITIES_PAGE_ID',
  'TIME_OFF_CALENDAR_ID',
  'TIME_OFF_ICS_URL',
];

/**
 * The environment this workspace is run with: a value the environment sets wins in one drafted from it; any other
 * workspace, and an empty copy, reads none of the environment's names of a workspace's settings.
 */
export function envFor(env: Env, workspace: Workspace | null): Env {
  if (workspace !== null && originOf(workspace.settings) === 'environment') return envWith(env, workspace);
  const own = copyEnv(env);
  return workspace === null ? own : envWith(own, workspace);
}

/** The copy's own environment: none of its names of a workspace's settings, which speak for a drafted one only. */
export function copyEnv(env: Env): Env {
  return Object.fromEntries(Object.entries(env).filter(([name]) => !WORKSPACE_NAMES.includes(name)));
}

/** The shape of the workspace's tracker; the usual one in an empty copy. */
export function shapeFor(workspace: Workspace | null): TrackerShape {
  return workspace === null ? USUAL_SHAPE : shapeOf(workspace.settings.tracker);
}

/** The team file the environment names (`TEAM_FILE`, /team/config.toml by default). */
function teamFileOf(env: Env): TomlTeamFile {
  return new TomlTeamFile(value(env, 'TEAM_FILE', DEFAULT_PLACES.team));
}

/** The workspace's settings the environment may set, each with how it is read from it. */
const FIXING: readonly (readonly [FixedPart, (env: Env) => string])[] = [
  ['site', siteOf],
  ['project', (env) => projectsNamed(env)],
  ['email', (env) => emailIn(env)],
  ['token', (env) => tokenIn(env)],
  ['prioritiesPage', (env) => value(env, 'PRIORITIES_PAGE_ID')],
  ['calendar', (env) => value(env, 'TIME_OFF_CALENDAR_ID')],
];

/**
 * What the copy's environment sets for a workspace drafted from it, by part, with the value it runs on: each name it
 * sets, and the time zone while the team file is there; nothing for any other workspace.
 */
export function fixedBy(env: Env, workspace: Workspace | null): Fixed {
  if (workspace === null || originOf(workspace.settings) !== 'environment') return {};
  const set = FIXING.map(([part, read]) => [part, read(env)] as const).filter(([, given]) => given !== '');
  const file = teamFileOf(env).documentOrNull();
  return Object.fromEntries(file === null ? set : [...set, ['timezone', teamFrom(file).timezone]]);
}

/** The copy's key: `VIKHA_KEY`, else at `VIKHA_KEY_FILE` (`CACHE_DIR`/workspace.key by default), made on the first start. */
export function sealerOf(env: Env): Sealer {
  const file = value(env, 'VIKHA_KEY_FILE', `${value(env, 'CACHE_DIR', DEFAULT_PLACES.data)}/workspace.key`);
  return new Sealer(copyKey({ given: value(env, 'VIKHA_KEY'), file }));
}

/** The copy's workspaces over its database, their tokens sealed with the copy's key, and the one it holds. */
interface Settled {
  readonly store: DbWorkspaces;
  readonly workspace: Workspace | null;
}

/** A workspace held over its store, and the team file as this server last kept it, when it has. */
interface Teamed extends Settled {
  readonly filed?: FiledTeam;
}

/**
 * The copy's workspace: the one kept, else the first drafted from the environment and the team file when the copy
 * never had one and they give anything; else none.
 *
 * @remarks
 * The tokens are sealed with the copy's key ({@link sealerOf}). A copy whose workspace was deleted stays empty across
 * restarts and upgrades.
 */
export async function settle(env: Env, db: Kysely<Database>): Promise<Settled> {
  const store = new DbWorkspaces(db, sealerOf(env));
  const kept = await store.first();
  if (kept !== null) return { store, workspace: kept };
  const file = teamFileOf(env).documentOrNull();
  const draft = { ...draftOf(env), settings: { ...draftOf(env).settings, team: file ?? undefined } };
  if (!givesAnything(draft) || (await store.hadOne())) return { store, workspace: null };
  return { store, workspace: (await store.keepFirst(draft)) ?? (await store.first()) };
}

/**
 * The workspace's team: in one drafted from the environment, the team file while it is there, kept in the workspace
 * whenever it changes; in a demo, the team the workspace keeps; nobody in an empty copy.
 */
export function teamFor(env: Env, teamed: Teamed, db: Kysely<Database>): TeamSource {
  const { store, workspace, filed = { text: null } } = teamed;
  if (workspace === null) return { read: () => Promise.resolve(teamFrom({})) };
  const kept = new DbTeam(db, workspace.id);
  if (originOf(workspace.settings) !== 'environment') return kept;
  const keep = (team: TeamToml): Promise<void> => store.keepTeam(workspace.id, team);
  const held = JSON.stringify(workspace.settings.team ?? null);
  return new FileFirstTeam(teamFileOf(env), kept, { keep, held, filed });
}
