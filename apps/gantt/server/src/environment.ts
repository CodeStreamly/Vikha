// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The copy's environment and its workspace's settings: the first workspace is drafted from the environment, and the
 * kept one fills what the environment leaves unset.
 *
 * @remarks
 * The environment's names for a workspace's settings stay as they were before the settings moved into the database
 * (`wiring.ts` lists them), so a copy upgrades without retyping anything and a value set there still wins.
 */
import type { TeamSource } from './application/ports.ts';
import { teamFrom, type Team, type TeamToml } from './domain/team.ts';
import type { Workspace, WorkspaceDraft } from './domain/workspace.ts';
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

/** The tracker's account and project, or null when any of the four settings is missing. */
export function accountOf(env: Env): TrackerAccount | null {
  const [email, token, site, project] = [emailIn(env), tokenIn(env), siteOf(env), value(env, 'JIRA_PROJECT')];
  return [email, token, site, project].includes('') ? null : { site, email, token, project };
}

/** The first workspace as the environment sets it today. */
export function draftOf(env: Env): WorkspaceDraft {
  const tracker = {
    site: siteOf(env),
    project: value(env, 'JIRA_PROJECT'),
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
    JIRA_PROJECT: value(env, 'JIRA_PROJECT', tracker.project),
    ATLASSIAN_EMAIL: emailIn(env, tracker.email),
    ATLASSIAN_API_TOKEN: tokenIn(env, trackerToken),
    PRIORITIES_PAGE_ID: value(env, 'PRIORITIES_PAGE_ID', tracker.prioritiesPage),
    TIME_OFF_CALENDAR_ID: value(env, 'TIME_OFF_CALENDAR_ID', timeOff.calendarId),
    TIME_OFF_ICS_URL: value(env, 'TIME_OFF_ICS_URL', timeOffAddress),
  };
}

/** The environment with the workspace's settings filled in, its tracker's shape, its team and the team's time zone. */
export interface Settled {
  readonly env: Env;
  readonly shape: TrackerShape;
  readonly team: TeamSource;
  readonly zone: string;
}

/** The team file the environment names (`TEAM_FILE`, /team/config.toml by default). */
function teamFileOf(env: Env): TomlTeamFile {
  return new TomlTeamFile(value(env, 'TEAM_FILE', DEFAULT_PLACES.team));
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

/**
 * The environment with the first workspace's settings, its tracker's shape and its team, each kept from the
 * environment and the team file on the first start.
 *
 * @remarks
 * The tokens are sealed with the copy's key at `VIKHA_KEY_FILE` (`CACHE_DIR`/workspace.key by default), made on the
 * first start. The team file, while there, is the team and is kept in the workspace whenever it changes.
 */
export async function settle(env: Env, db: Kysely<Database>): Promise<Settled> {
  const sealer = new Sealer(
    keyAt(value(env, 'VIKHA_KEY_FILE', `${value(env, 'CACHE_DIR', DEFAULT_PLACES.data)}/workspace.key`)),
  );
  const store = new DbWorkspaces(db, sealer);
  const teamFile = teamFileOf(env);
  const file = teamFile.documentOrNull();
  const workspace = await store.firstOr({
    ...draftOf(env),
    settings: { ...draftOf(env).settings, team: file ?? undefined },
  });
  const keep = (team: TeamToml): Promise<void> => store.keepTeam(workspace.id, team);
  const last = JSON.stringify(workspace.settings.team ?? null);
  const team = new FileFirstTeam(teamFile, new DbTeam(db, workspace.id), { keep, last });
  const zone = (await team.read()).timezone;
  return { env: envWith(env, workspace), shape: shapeOf(workspace.settings.tracker), team, zone };
}
