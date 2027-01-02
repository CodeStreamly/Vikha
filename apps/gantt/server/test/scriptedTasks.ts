// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The store of a workspace's tasks over a database that answers from a script: two tasks of «Harbor», with
 * the rows of their links and of their histories a test gives it.
 */
import { randomUUID } from 'node:crypto';
import type { UnknownRow } from 'kysely';
import { z } from 'zod';
import { scopeFor } from '../src/infrastructure/database/queries.ts';
import { DbTasks } from '../src/infrastructure/database/tasks.ts';
import { scriptedDatabase } from './scriptedDatabase.ts';
import { makeTaskRow } from './taskRow.ts';

/** What a key of a project's own is made beside, in a workspace that has none. */
export const AT_ACME = { address: 'acme', tracker: new Set<string>() };

/** The row of a list's only entry, known by this word. */
const makeEntry = (id: string, more: UnknownRow): UnknownRow => ({
  ...{ id, key: `row-${id}`, position: 0 },
  ...{ name: null, isExample: false },
  ...more,
});

/** The row of a link by which the second task waits for the first, made by pm-1 on 2 Dec 2026. */
export const makeLinkRow = (over: UnknownRow = {}): UnknownRow => ({
  ...{ id: 'link-1', place: '1', kind: 'startAfterEnd' },
  ...{ from_task_id: 'task-2', from_key: null, to_task_id: 'task-1', to_key: null },
  ...{ made_by: 'pm-1', made_agent: null, made_at: '2026-12-02 10:00:00', removed_at: null },
  ...over,
});

/** The row of the first task's move into work on 2 Dec 2026, by pm-1. */
export const makeMoveRow = (over: UnknownRow = {}): UnknownRow => ({
  ...{ task_id: 'task-1', field: 'status', was: 'To Do', becomes: 'In Progress' },
  ...{ was_means: 'todo', becomes_means: 'progress' },
  ...{ by_person: 'pm-1', agent: null, at: '2026-12-02 10:00:00', comment: null },
  ...{ link_id: null, link_kind: null, link_name: null, link_side: null, stood: null },
  ...over,
});

/** The row of a line that tells of a link of the first task, related to one of the tracker's that day. */
export const makeLinkLineRow = (over: UnknownRow = {}): UnknownRow =>
  makeMoveRow({
    ...{ field: 'link', was: null, becomes: 'AC-1', was_means: null, becomes_means: null },
    ...{ link_id: 'link-1', link_kind: 'related', link_side: 'from' },
    ...over,
  });

/** The rows of the workspace beside its two tasks. */
interface RowsGiven {
  readonly links?: readonly UnknownRow[];
  readonly lines?: readonly UnknownRow[];
}

/** The ids, of these, a digest was not told are held already. */
function unheld(ids: readonly string[], values: readonly unknown[]): UnknownRow[] {
  const held = values.flatMap((value) => z.array(z.string()).safeParse(value).data ?? []);
  return ids.filter((id) => !held.includes(id)).map((id) => ({ id, version: '1' }));
}

/** What a statement is answered with by the words it has; nothing where it has none of them. */
function answered({ links = [], lines = [] }: RowsGiven, text: string, values: readonly unknown[]): UnknownRow[] {
  const [todo, task] = [makeEntry('todo', { means: 'todo' }), makeEntry('task', { level: 'task', statuses: null })];
  const ids = ['task-1', 'task-2'];
  const linked = links.map(({ id }) => String(id));
  const rows: readonly (readonly [words: string, rows: readonly UnknownRow[]])[] = [
    ['AS statuses', [{ statuses: [todo], types: [task], priorities: [], choices: [] }]],
    ['FROM workspaces', [{ id: 'acme' }]],
    ['WITH kept AS', unheld(text.includes('"kept_links"') ? linked : ids, values)],
    ['from "kept_links"', links],
    ['from "tasks"', ids.map((id, at) => ({ ...makeTaskRow({ id }), placed: String(at) }))],
    ['from "task_keys"', ids.map((id) => ({ task_id: id, task_key: id.replace('task', 'HARB'), is_present: true }))],
    ['from "task_log"', lines],
  ];
  return [...(rows.find(([words]) => text.includes(words))?.[1] ?? [])];
}

/** The store over these rows, and each statement it asked, in order. */
export function scriptedTasks(given: RowsGiven = {}): {
  readonly store: DbTasks;
  readonly asked: ReturnType<typeof scriptedDatabase>['asked'];
} {
  const { db, asked } = scriptedDatabase((text, values) => answered(given, text, values));
  return { store: new DbTasks(db, scopeFor(randomUUID())), asked };
}
