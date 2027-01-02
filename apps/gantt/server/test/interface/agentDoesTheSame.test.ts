// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Whatever a person does on the page, their agent does too (#815): each save of the page the app registers has the
 * agent's action for it, or is a person's alone, or waits for the issue that brings one.
 *
 * @remarks
 * A new save is one more line here, and it comes in the change that brings the save.
 *
 * @knownIssue scope - an agent has no action yet for the saves that wait here: the team, the settings, the updates (#815)
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { z } from 'zod';
import { app, result } from '../agent.ts';
import { waitingCopy } from '../waiting.ts';

/** Names given in groups, each group by what they share. */
type Shared = readonly (readonly [string, readonly string[]])[];

/** The agent's actions, by the save of the page each stands for. */
const BY_AGENT: Shared = [
  ['POST /api/costs', ['record_cost', 'change_cost', 'remove_cost', 'restore_cost']],
  ['POST /api/payments', ['add_payment']],
  [
    'POST /api/payments/:id',
    [
      ...['record_receipt', 'change_receipt', 'remove_receipt', 'restore_receipt'],
      ...['change_payment', 'take_out_payment', 'restore_payment', 'say_money_not_come'],
    ],
  ],
  ['POST /api/people/:person/card', ['change_person']],
  ['POST /api/problems', ['dismiss_problem']],
  ['POST /api/problems/checks', ['switch_check']],
  ['POST /api/problems/marks', ['mark_task']],
  ['POST /api/projects', ['create_project']],
  ['POST /api/projects/:id', ['change_project', 'choose_priorities']],
  ['POST /api/refresh', ['refresh_plan']],
  ['POST /api/task-links', ['change_task']],
  ['POST /api/task-links/:id', ['change_task']],
  ['POST /api/tasks', ['create_task']],
  ['POST /api/tasks/:key', ['change_task']],
  ['POST /api/tasks/:key/comments', ['comment_task']],
  ['POST /api/time-off', ['add_time_off', 'change_time_off', 'decide_time_off', 'withdraw_time_off']],
  ['POST /api/updates', ['start_update']],
  ['POST /api/workspace/delete', ['delete_workspace']],
  [
    'POST /api/workspace/work',
    [
      ...['add_status', 'add_type', 'change_status', 'change_type', 'remove_status', 'remove_type'],
      ...['add_priority', 'change_priority', 'order_priorities', 'remove_priority'],
    ],
  ],
  ['PUT /api/match', ['match_tracker_person']],
];

/** The saves that are a person's alone, by why each is. */
const BY_PERSON: Shared = [
  [
    'signing in and out, and which workspace the browser has open',
    ['POST /api/sign-out', 'POST /api/who', 'PUT /api/session'],
  ],
  [
    'joining a workspace, by the address the person proves',
    ['POST /api/invitations/accept', 'POST /api/invitations/accept-open', 'POST /api/invitations/read'],
  ],
  [
    'letting a client in, changing what it may and ending it',
    [
      ...['DELETE /api/connections/:grant', 'DELETE /api/connections/:grant/everywhere'],
      ...['PUT /api/connections/:grant', 'PUT /api/connections/:grant/places'],
    ],
  ],
  [
    'a key, or an account of an outside service',
    [
      ...['DELETE /api/copy/sign-in', 'DELETE /api/copy/sign-in/trial', 'PUT /api/copy/sign-in'],
      ...['DELETE /api/workspaces/:id/agent-key', 'POST /api/workspaces/:id/agent-key'],
      ...['PUT /api/workspaces/:id/agent-key', 'POST /api/workspace/calendar', 'POST /api/workspace/tracker'],
    ],
  ],
  ['their own name and photo, and the notes that nobody else reads', ['PUT /api/notes', 'PUT /api/profile']],
  ['all of the copy’s data, as a file its owner keeps', ['POST /api/backup', 'PUT /api/backup']],
  ['no act of a person: the page reports its own error', ['POST /api/errors']],
];

/** The saves whose action comes with the issue in the header. */
const WAITING = [
  ...['DELETE /api/workspace/example', 'POST /api/invitations', 'POST /api/updates/check', 'POST /api/workspaces'],
  ...['PUT /api/members', 'PUT /api/settings', 'PUT /api/updates/channel', 'PUT /api/updates/night'],
  ...['POST /api/workspace/roles', 'PUT /api/workspace'],
];

/** Every name of the groups. */
function namesOf(groups: Shared): string[] {
  return groups.flatMap(([, names]) => names);
}

/** The saves of the page the app registers, `METHOD path` without what a parameter may hold. */
async function saves(): Promise<string[]> {
  const { routes } = (await waitingCopy({ on: 'machine' })).app;
  const saving = routes.filter(({ method, path }) => !['ALL', 'GET'].includes(method) && path.startsWith('/api/'));
  return saving.map(({ method, path }) => `${method} ${path.replaceAll(/\{[^/]+\}/gu, '')}`).sort();
}

/** The names of the actions an agent is offered. */
async function offered(): Promise<string[]> {
  const { tools } = z
    .object({ tools: z.array(z.object({ name: z.string() })) })
    .parse(await result(await app(), 'tools/list'));
  return tools.map(({ name }) => name);
}

test('AC7: each save of the page has the agent’s action for it, is a person’s alone, or waits for its issue', async () => {
  assert.deepEqual(await saves(), [...BY_AGENT.map(([save]) => save), ...namesOf(BY_PERSON), ...WAITING].sort());
});

test('AC7: the agent is offered every action named here, and no other that changes anything', async () => {
  const reading = (name: string): boolean => name.startsWith('read_') || name === 'find_tasks';
  const changing = (await offered()).filter((name) => !reading(name));
  assert.deepEqual(changing.sort(), [...new Set(namesOf(BY_AGENT))].sort());
});
