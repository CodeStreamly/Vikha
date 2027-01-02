// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The tracker's projects a workspace reads, one added as a project of Vikha is made together with it, in the
 * transaction that makes it.
 *
 * @security the workspace's settings, by one who may have no right to edit them - one key is added to the projects read
 *   and nothing else of the settings is written
 */
import { oneProject } from '@vikha/domain';
import { sql } from 'kysely';
import { z } from 'zod';
import type { WorkspaceEntry } from '../../application/workspacePorts.ts';
import { NO_WORKSPACE, RefusedError } from '../../domain/recording.ts';
import type { TrackerSettings } from '../../domain/workspace.ts';
import { TRACKER } from './keptWorkspace.ts';
import type { In } from './queries.ts';
import { keepLine } from './workspaceLog.ts';

/** The tracker's part of the settings of a workspace's row. */
const ROW = z.object({ tracker: TRACKER });

/**
 * The tracker's settings as kept, the workspace's row held until this transaction ends: taken before any other row of
 * it, so a save of the settings waits for the project or the project for the save.
 *
 * @throws RefusedError when no such workspace is kept.
 */
export async function trackerHeld({ db, scope }: In): Promise<TrackerSettings> {
  const held = sql`SELECT settings -> 'tracker' AS tracker FROM workspaces WHERE id = ${scope} FOR NO KEY UPDATE`;
  const [row] = (await held.execute(db)).rows;
  if (row === undefined) throw new RefusedError(NO_WORKSPACE);
  return ROW.parse(row).tracker;
}

/**
 * Read the tracker's project with this key too, beside those the settings held read, with the line of their history.
 *
 * @remarks
 * The first of them is kept as `project` too, for the release before (`oneProject`), and what tells a project is kept with
 * them: settings from before several projects say it only by having none.
 */
export async function readToo(
  { db, scope }: In,
  tracker: TrackerSettings,
  { key, entry }: { readonly key: string; readonly entry: WorkspaceEntry },
): Promise<void> {
  const { projects, way } = tracker;
  const read = projects === 'all' ? projects : [...projects, key];
  const kept = JSON.stringify({ projects: read, project: oneProject(read), way });
  await sql`UPDATE workspaces SET updated_at = now(),
      settings = jsonb_set(settings, '{tracker}', settings -> 'tracker' || ${kept}::jsonb)
    WHERE id = ${scope}`.execute(db);
  await keepLine({ db, scope }, entry);
}
