// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Every field a task's history can name, and a line of each, from none to none. */
import type { TaskHistoryField } from '@vikha/domain';
import { makeMoveRow } from './scriptedTasks.ts';

/** Each field of a history; the compiler names one that is not here. */
const NAMED: Readonly<Record<TaskHistoryField, true>> = {
  ...{ type: true, status: true, epic: true, parent: true, project: true, title: true, blocks: true },
  ...{ blockedNote: true, priority: true, labels: true, assignee: true, owner: true },
  ...{ start: true, due: true, notBefore: true, notAfter: true, began: true, closed: true },
  ...{ estimate: true, remaining: true, ai: true, description: true, criteria: true, repo: true, components: true },
  agents: true,
};

/** The row of a line of this field, from none to none, as the database keeps it. */
export const makeEmptyRow = (field: string): ReturnType<typeof makeMoveRow> =>
  makeMoveRow({ field, was: null, becomes: null, was_means: null, becomes_means: null });

/** The same line as the exported file holds it. */
export const makeEmptyLine = (
  field: string,
): Readonly<Record<'field' | 'at' | 'by', string>> & Readonly<Record<'from' | 'to', null>> => ({
  field,
  from: null,
  to: null,
  at: '2026-12-02T10:00',
  by: 'pm-1',
});

/** The fields, one by one. */
export const HISTORY_FIELDS: readonly string[] = Object.keys(NAMED);
