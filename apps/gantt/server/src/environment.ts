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
import type { TeamSource } from './application/ports.ts';
import { teamFrom, type Team, type TeamToml } from './domain/team.ts';
import { givesAnything, originOf, type Workspace, type WorkspaceDraft } from './domain/workspace.ts';
import type { Fixed } from './domain/settingsRunning.ts';
import type { Kysely } from 'kysely';
import { shapeOf, USUAL_SHAPE, type TrackerShape } from './infrastructure/atlassian/shape.ts';
import type { Database } from './infrastructure/database/schema.ts';
import { DbTeam } from './infrastructure/database/team.ts';
import { DbWorkspaces } from './infrastructure/database/workspaces.ts';
import { TomlTeamFile } from './infrastructure/files.ts';
import { keyAt, Sealer } from './infrastructure/sealing.ts';
import type { TrackerAccount } from './infrastructure/atlassian/sources.ts';

/** The environment the server reads. */
export type Env = Readonly<Record<string, string | undefined>>;

/** Where the copy's files are when the environment names no other place (the image's mounts). */
export const DEFAULT_PLACES = {
  data: '/data',
  team: '/team/config.toml',
  payments: '/finance/payments.json',
} as const;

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

/** The tracker's account and projects, or null when any of the four settings is missing. */
export function accountOf(env: Env): TrackerAccount | null {
  const [email, token, site, projects] = [emailIn(env), tokenIn(env), siteOf(env), projectsNamed(env)];
  return [email, token, site, projects].includes('') ? null : { site, email, token, projects: projectsIn(projects) };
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

/** How a team is kept in the workspace, and the team the workspace holds now, as JSON. */
interface TeamKeeping {
  readonly keep: (team: TeamToml) => Promise<void>;
  readonly last: string;
}

/**
 * The team file while it is there, kept in the workspace each time it reads differently; the workspace's copy once
 * it is gone.
 *
 * @remarks
 * The file wins as an environment value does: a person taken out of it is out at once, and stays out after the file
 * is removed.
 */
class FileFirstTeam implements TeamSource {
  readonly #file: TomlTeamFile;
  readonly #kept: TeamSource;
  readonly #keep: (team: TeamToml) => Promise<void>;
  #last: string;

  /** This file over this workspace's copy: how a team is kept there, and the team it holds now (as JSON). */
  constructor(file: TomlTeamFile, kept: TeamSource, keeping: TeamKeeping) {
    this.#file = file;
    this.#kept = kept;
    this.#keep = keeping.keep;
    this.#last = keeping.last;
  }

  /** The team as the file says it, else as the workspace keeps it. */
  async read(): Promise<Team> {
    const document = this.#file.documentOrNull();
    if (document === null) return await this.#kept.read();
    const text = JSON.stringify(document);
    if (text !== this.#last) {
      await this.#keep(document);
      this.#last = text;
    }
    return teamFrom(document);
  }
}

/** The copy's key at `VIKHA_KEY_FILE` (`CACHE_DIR`/workspace.key by default), made on the first start. */
export function sealerOf(env: Env): Sealer {
  return new Sealer(
    keyAt(value(env, 'VIKHA_KEY_FILE', `${value(env, 'CACHE_DIR', DEFAULT_PLACES.data)}/workspace.key`)),
  );
}

/** The copy's workspaces over its database, their tokens sealed with the copy's key, and the one it holds. */
interface Settled {
  readonly store: DbWorkspaces;
  readonly workspace: Workspace | null;
}

/**
 * The copy's workspace: the one kept, else the first drafted from the environment and the team file when the copy
 * never had one and they give anything; else none.
 *
 * @remarks
 * The tokens are sealed with the copy's key at `VIKHA_KEY_FILE` (`CACHE_DIR`/workspace.key by default), made on the
 * first start. A copy whose workspace was deleted stays empty across restarts and upgrades.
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
export function teamFor(env: Env, { store, workspace }: Settled, db: Kysely<Database>): TeamSource {
  if (workspace === null) return { read: () => Promise.resolve(teamFrom({})) };
  const kept = new DbTeam(db, workspace.id);
  if (originOf(workspace.settings) !== 'environment') return kept;
  const keep = (team: TeamToml): Promise<void> => store.keepTeam(workspace.id, team);
  const last = JSON.stringify(workspace.settings.team ?? null);
  return new FileFirstTeam(teamFileOf(env), kept, { keep, last });
}
