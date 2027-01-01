// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The priorities of a workspace's tasks as held in the database, and which of them each project chose. */
import {
  PRIORITY_COLORS,
  USUAL_PRIORITIES,
  type PriorityChoice,
  type WorkPriorities,
  type WorkPriority,
} from '@vikha/domain';
import { sql, type RawBuilder } from 'kysely';
import { z } from 'zod';
import type { KeptWork } from '../../domain/keptWork.ts';
import type { Scope } from './queries.ts';

/** A priority as read: its row's id beside the one it is known by, whether the example added it and a new task gets it. */
const PRIORITY = z.object({
  ...{ key: z.string(), isExample: z.boolean(), id: z.string(), name: z.string().nullable() },
  ...{ color: z.enum(PRIORITY_COLORS), note: z.string().nullable(), isFirst: z.boolean() },
});

/** A priority a project works with as read. */
const CHOSEN = z.object({
  ...{ project: z.string(), id: z.string() },
  ...{ isFirst: z.boolean(), note: z.string().nullable() },
});

/** The columns of the priorities, beside those of the other lists in one row. */
export const RANKS = { priorities: z.array(PRIORITY), choices: z.array(CHOSEN) };

/** The rows of the priorities and of the projects' choices. */
interface RanksRead {
  readonly priorities: readonly z.infer<typeof PRIORITY>[];
  readonly choices: readonly z.infer<typeof CHOSEN>[];
}

/** The two columns of the priorities in the statement that reads the lists. */
export function ranksOf(scope: Scope): RawBuilder<unknown> {
  return sql`(SELECT coalesce(jsonb_agg(jsonb_build_object('key', id, 'id', coalesce(word, id::text), 'name', name,
        'isExample', is_example, 'color', color, 'note', note, 'isFirst', is_first) ORDER BY position), '[]'::jsonb)
      FROM task_priorities WHERE workspace_id = ${scope}) AS priorities,
    (SELECT coalesce(jsonb_agg(jsonb_build_object('project', project, 'id', priority, 'isFirst', is_first, 'note', note)
        ORDER BY project), '[]'::jsonb)
      FROM project_priorities WHERE workspace_id = ${scope}) AS choices`;
}

/** The list in these rows; the one every workspace starts with while it keeps none of its own. */
function listIn(rows: RanksRead['priorities']): WorkPriorities {
  const first = rows.find(({ isFirst }) => isFirst) ?? rows[0];
  if (first === undefined) return USUAL_PRIORITIES;
  const priorities = rows.map(({ id, name, color, note }): WorkPriority => ({ id, name, color, note }));
  return { priorities, priority: first.id };
}

/** What each project chose, by its id, in the workspace's order. */
function choicesIn(rows: RanksRead['choices'], { priorities }: WorkPriorities): Map<string, PriorityChoice> {
  const byProject = Map.groupBy(rows, ({ project }) => project);
  return new Map(
    [...byProject].map(([project, own]) => {
      const ids = priorities.map(({ id }) => id).filter((id) => own.some((one) => one.id === id));
      const first = own.find(({ isFirst }) => isFirst)?.id ?? '';
      const notes = own.flatMap(({ id, note }) => (note === null ? [] : [[id, note] as const]));
      return [project, { ids, first, notes: Object.fromEntries(notes) }];
    }),
  );
}

/** The priorities in these rows, and what each project chose of them. */
export function ranksIn({ priorities, choices }: RanksRead): Omit<KeptWork, 'statuses' | 'types'> {
  const list = listIn(priorities);
  return { ...list, choices: choicesIn(choices, list) };
}
