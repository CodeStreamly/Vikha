// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What a change keeps of the links between tasks, written in the transaction of the tasks it was made over. */
import { sql } from 'kysely';
import type { LinksWritten } from '../../domain/keptLinks.ts';
import { linkRow } from './linkRows.ts';
import type { In } from './queries.ts';
import { insertRows } from './rows.ts';

/** Mark these links as taken away, each by whom and when; one that is taken away already stays as it was. */
async function takeAway({ db, scope }: In, removed: LinksWritten['removed']): Promise<void> {
  if (removed.length === 0) return;
  const [ids, by] = [removed.map(({ id }) => id), removed.map((one) => one.by)];
  const [agents, at] = [removed.map(({ agent }) => agent ?? null), removed.map((one) => one.at)];
  await sql`UPDATE kept_links SET removed_by = gone.by, removed_agent = gone.agent, removed_at = gone.at, updated_at = now()
    FROM unnest(${ids}::uuid[], ${by}::text[], ${agents}::text[], ${at}::timestamp[]) AS gone (id, by, agent, at)
    WHERE kept_links.workspace_id = ${scope} AND kept_links.id = gone.id AND kept_links.removed_at IS NULL`.execute(db);
}

/** Put these links back as they were made. */
async function putBack({ db, scope }: In, ids: LinksWritten['back']): Promise<void> {
  if (ids.length === 0) return;
  await sql`UPDATE kept_links SET removed_by = NULL, removed_agent = NULL, removed_at = NULL, updated_at = now()
    WHERE workspace_id = ${scope} AND id = ANY(${[...ids]}::uuid[])`.execute(db);
}

/**
 * Write what a change keeps of the links, its tasks by the ids of their rows: first those taken away, so that another
 * may be made in the place of one in the same change.
 */
export async function writeLinks(
  into: In,
  { made, removed, back }: LinksWritten,
  ids: ReadonlyMap<string, string>,
): Promise<void> {
  await takeAway(into, removed);
  await putBack(into, back);
  const rows = made.map((link) => ({ ...linkRow(link, ids), workspace_id: into.scope }));
  await insertRows(into.db, 'kept_links', rows);
}
