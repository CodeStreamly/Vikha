// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Every table that holds a workspace's rows, written out by hand, so a new one is noticed; and those no page follows.
 */
export const WORKSPACE_TABLES = [
  'agent_clients',
  'agent_codes',
  'agent_grants',
  'agent_key',
  'agent_tokens',
  'calendar_events',
  'calendars',
  'cost_log',
  'cost_payments',
  'costs',
  'file_links',
  'finance',
  'invoices',
  'item_marks',
  'kept_links',
  'payment_log',
  'payments',
  'person_card_log',
  'person_cards',
  'person_notes',
  'problem_checks',
  'problem_dismissals',
  'profiles',
  'project_log',
  'project_priorities',
  'project_rankings',
  'projects',
  'receipts',
  'settings',
  'task_comments',
  'task_keys',
  'task_links',
  'task_log',
  'task_numbers',
  'task_priorities',
  'task_statuses',
  'task_type_statuses',
  'task_types',
  'tasks',
  'time_off',
  'time_off_log',
  'tracker_pulls',
  'tracker_tasks',
  'workspace_changes',
  'workspace_former_addresses',
  'workspace_invitations',
  'workspace_log',
  'workspace_members',
  'workspace_role_log',
  'workspace_roles',
  'workspace_visits',
];

/**
 * The workspace tables no open page follows, by name: a write in them tells nothing.
 *
 * @remarks
 * The mark a page follows (`src/domain/seenMark.ts`) is read from none: a note on a person is its author's alone (#12),
 * a tracker's tasks are told once the plan is drawn from them (#235), a visit with the list of workspaces (#388), a link
 * to a file with the agent that asked for it.
 */
export const SILENT = ['file_links', 'person_notes', 'tracker_pulls', 'tracker_tasks', 'workspace_visits'];

/** The workspace tables a migration emptied and nothing fills again, by name: a later version drops them. */
export const EMPTIED = ['calendar_events', 'calendars'];

/** The workspace tables nothing writes any more, by name: the emptied ones, and what a later migration was filled from. */
export const UNWRITTEN = ['task_links', ...EMPTIED];
