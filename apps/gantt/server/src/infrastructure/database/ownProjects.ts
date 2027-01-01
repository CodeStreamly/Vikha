// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The projects a workspace keeps in Vikha as held in the database, for a change of what stands in them. */
import type { In } from './queries.ts';

/** Each project the workspace keeps in Vikha, by its id, with the code its tasks' keys start with. */
export async function ownProjects({ db, scope }: In): Promise<ReadonlyMap<string, string | null>> {
  const own = await db
    .selectFrom('projects')
    .select(['project', 'code'])
    .where('workspace_id', '=', scope)
    .where('is_own', '=', true)
    .execute();
  return new Map(own.map(({ project, code }) => [project, code]));
}
