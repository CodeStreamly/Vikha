// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The row of a task kept in Vikha, as one saved before tasks had a priority and labels has it. */
import type { rowOf, taskOf } from '../src/infrastructure/database/taskRows.ts';

/** Where the rows a task names are: a task of the starting type, not started, under none. */
export const makeTaskPlace = (over: Partial<Parameters<typeof rowOf>[1]> = {}): Parameters<typeof rowOf>[1] => ({
  ...{ id: 'task-1', parent: null, type: 'row-task', status: 'row-todo' },
  ...over,
});

/** «Checkout» of «Harbor», made by pm-1 on 1 Dec 2026, any of its columns said otherwise. */
export const makeTaskRow = (over: Partial<Parameters<typeof taskOf>[0]> = {}): Parameters<typeof taskOf>[0] => ({
  ...{ id: 'task-1', project: 'harbor', task_type_id: 'row-task', task_status_id: 'row-todo', parent_id: null },
  ...{ title: 'Checkout', blocked_note: null, priority: null, labels: null, assignee: null, answers_for: null },
  ...{ starts_on: null, due_on: null, not_before: null, not_after: null },
  ...{ estimate: null, estimated_on: null, remaining: null, with_ai: false },
  ...{ description: null, criteria: null, repo: null, components: null },
  ...{ agents_off_by: null, agents_off_at: null, began_on: null, closed_on: null, is_example: false },
  ...{ made_by: 'pm-1', made_at: '2026-12-01 09:00:00', made_comment: null, made_agent: null },
  ...{ changed_at: '2026-12-01 09:00:00', asked_as: null },
  ...over,
});
