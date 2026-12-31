// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Workspaces in a database whose settings say what their tracker is read for, as a pull is judged by. */
import { sql, type Kysely } from 'kysely';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import type { TrackerRead } from '../../src/domain/trackerRead.ts';
import { makeWorkspaceSettings } from '../workspaces.ts';
import { withWorkspace } from './databases.ts';

/** What the settings of every workspace here say. */
export const TRACKED: TrackerRead = makeWorkspaceSettings().tracker;

/** Every workspace of the database connected to a tracker, read for this. */
export async function connectTrackers(db: Kysely<Database>, read: TrackerRead = TRACKED): Promise<void> {
  const settings = makeWorkspaceSettings();
  const kept = JSON.stringify({ ...settings, tracker: { ...settings.tracker, ...read } });
  await sql`UPDATE workspaces SET settings = ${kept}::jsonb`.execute(db);
}

/** A migrated database of one workspace connected to its tracker, for this body. */
export function withTracked<T>(body: (db: Kysely<Database>) => Promise<T>): Promise<T> {
  return withWorkspace(async (db) => {
    await connectTrackers(db);
    return await body(db);
  });
}
