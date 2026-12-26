// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A project opened to the person who made it, in the transaction that makes it.
 *
 * @security one person's access to one project - adds the project just made to the list of its maker's own row alone; a
 * row that sees every project, or was closed or taken away since, is left as it is
 */
import { sql } from 'kysely';
import type { KnownProject } from '../../domain/projects.ts';
import type { In } from './queries.ts';

/** Add the project to those its maker, by their email, sees, saying why; nothing for one who sees every project. */
export async function openedToMaker(
  { db, scope }: In,
  maker: string,
  { id, name }: Pick<KnownProject, 'id' | 'name'>,
): Promise<void> {
  await db
    .updateTable('workspace_members')
    .set({
      access: sql<string>`jsonb_set(access, '{projects}', (access -> 'projects') || jsonb_build_array(${id}::text))`,
      changed_by: maker,
      change_note: `Made the project «${name}»`,
      updated_at: sql<string>`now()`,
    })
    .where('workspace_id', '=', scope)
    .where('email', '=', maker)
    .where('state', '=', 'active')
    .where(sql<boolean>`jsonb_typeof(access -> 'projects') = 'array'`)
    .execute();
}
