// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Rows of the links between two tasks, and what a line of a history says of one, read into the domain's shapes and
 * written as rows.
 */
import type { LinkSide, LinkStood } from '@vikha/domain';
import type { Insertable, Selectable } from 'kysely';
import { z } from 'zod';
import type { KeptLink, LinkLine } from '../../domain/keptLinks.ts';
import { minuteOf } from './connection.ts';
import { heldUnder } from './rows.ts';
import type { TaskTables } from './decisionTables.ts';

/** A link's row, but for what only the database reads and who took it away, which its lines tell. */
export type LinkRow = Omit<
  Selectable<TaskTables['kept_links']>,
  'workspace_id' | 'removed_by' | 'removed_agent' | 'created_at' | 'updated_at'
>;

/** The key of the task at one end: the one it has now when Vikha keeps it, else the tracker's. */
function endOf(task: string | null, key: string | null, keyOf: ReadonlyMap<string, string>): string {
  return task === null ? z.string().parse(key) : heldUnder(keyOf, task);
}

/** The link in this row, by the keys the tasks with these ids have now. */
export function linkOf(row: LinkRow, keyOf: ReadonlyMap<string, string>): KeptLink {
  const { id, kind, made_by: by, made_at: at, made_agent: agent } = row;
  return {
    ...{ id, kind, by, at: at === null ? null : minuteOf(at) },
    from: endOf(row.from_task_id, row.from_key, keyOf),
    to: endOf(row.to_task_id, row.to_key, keyOf),
    ...(agent === null ? {} : { agent }),
  };
}

/** The row of a new link, its tasks by the ids of their rows; a key none of them has or had is a tracker's. */
export function linkRow(
  { id, kind, from, to, by, at, agent }: KeptLink,
  ids: ReadonlyMap<string, string>,
): Omit<Insertable<TaskTables['kept_links']>, 'workspace_id'> {
  const [fromTask, toTask] = [ids.get(from), ids.get(to)];
  return {
    ...{ id, kind },
    ...{ from_task_id: fromTask ?? null, from_key: fromTask === undefined ? from : null },
    ...{ to_task_id: toTask ?? null, to_key: toTask === undefined ? to : null },
    ...{ made_by: by, made_agent: agent ?? null, made_at: at },
  };
}

/** Where the other task stood, as a line keeps it. */
const STOOD: z.ZodType<LinkStood> = z.union([
  z.object({ type: z.string(), project: z.string() }),
  z.object({ tracker: z.literal(true) }),
]);

/** A task's side of a link. */
const SIDE: z.ZodType<LinkSide> = z.enum(['from', 'to']);

/** The columns of a line that tell of a link. */
type LinkTelling = Pick<
  Selectable<TaskTables['task_log']>,
  'was' | 'becomes' | 'link_id' | 'link_kind' | 'link_name' | 'link_side' | 'stood'
>;

/** What the line in this row says of its link, beside who changed it, when and why. */
export function linkLineOf(row: LinkTelling): Omit<LinkLine, 'by' | 'at' | 'agent' | 'comment'> {
  return {
    field: 'link',
    ...{ link: z.string().parse(row.link_id), kind: z.string().parse(row.link_kind), name: row.link_name },
    side: SIDE.parse(row.link_side),
    ...{ from: z.string().nullable().parse(row.was), to: z.string().nullable().parse(row.becomes) },
    stood: STOOD.nullable().parse(row.stood),
  };
}

/** The columns of a line that tell of this link; empty for a line that tells of none. */
export function linkColumns(
  line: LinkLine | null,
): Pick<Insertable<TaskTables['task_log']>, 'link_id' | 'link_kind' | 'link_name' | 'link_side' | 'stood'> {
  if (line === null) return {};
  const { link, kind, name, side, stood } = line;
  return {
    ...{ link_id: link, link_kind: kind, link_name: name, link_side: side },
    stood: stood === null ? null : JSON.stringify(stood),
  };
}
