// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Nothing of one workspace reaches a person of another (#244): Acme's copy, wired by its composition root over a real
 * PostgreSQL, serves its person and agent through every HTTP route and MCP tool while Quillbrook Studio sits in the
 * same database under the same ids; no answer holds anything of Quillbrook's, its rows
 * stay as they were, Acme's writes land in Acme and Acme's delete leaves Quillbrook whole.
 *
 * @remarks
 * Every route the app registers and every tool an agent is offered is written out here, so a new one fails the test
 * until it is called too. The releases and the NBU are never asked: their sender refuses, as with no network; pg_dump
 * is the tests' own. The copy's environment names a sign-in server, so the routes of its own Google client answer 404.
 */
import assert from 'node:assert/strict';
import { test, vi } from 'vitest';
import { pgDump } from '../pgDumping.ts';
import { crossed } from './crossing.ts';
vi.mock('../../src/infrastructure/http.ts', async (original) => (await import('./offline.ts')).offline(original));
vi.stubEnv('PATH', `${pgDump().folder}:/usr/bin:/bin`);

/** How long one run may take: a database made, migrated, filled and called some sixty times. */
const RUN = 60_000;

/** Every route the copy registers, with sign-in set up and without, as `METHOD path`. */
const ROUTES = [
  'ALL /mcp',
  'DELETE /api/connections/:grant{[A-Za-z0-9-]{1,64}}',
  'DELETE /api/connections/:grant{[A-Za-z0-9-]{1,64}}/everywhere',
  'DELETE /api/copy/sign-in',
  'DELETE /api/copy/sign-in/trial',
  'DELETE /api/workspace/example',
  'DELETE /api/workspaces/:id{[A-Za-z0-9-]{1,64}}/agent-key',
  'GET /*',
  'GET /.well-known/oauth-authorization-server',
  'GET /.well-known/oauth-protected-resource',
  'GET /.well-known/oauth-protected-resource/mcp',
  'GET /api/backup',
  'GET /api/changes',
  'GET /api/connections',
  'GET /api/copy/sign-in',
  'GET /api/export',
  'GET /api/invitations',
  'GET /api/match',
  'GET /api/members',
  'GET /api/notes',
  'GET /api/people/:person/picture',
  'GET /api/plan',
  'GET /api/rates',
  'GET /api/session',
  'GET /api/settings',
  'GET /api/tracker/projects',
  'GET /api/updates',
  'GET /api/workspace',
  'GET /api/workspace/calendar',
  'GET /api/workspace/problems',
  'GET /api/workspaces',
  'GET /api/workspaces/:id{[A-Za-z0-9-]{1,64}}/agent-key',
  'GET /api/workspaces/address',
  'GET /auth/back',
  'GET /auth/calendar',
  'GET /auth/start/:way{[a-z_]{1,32}}',
  'GET /auth/trial',
  'GET /connect',
  'GET /health',
  'GET /invite',
  'GET /mcp/authorize',
  'GET /mcp/consent',
  'GET /workspace/delete',
  'POST /api/backup',
  'POST /api/costs',
  'POST /api/errors',
  'POST /api/invitations',
  'POST /api/invitations/accept',
  'POST /api/invitations/accept-open',
  'POST /api/invitations/read',
  'POST /api/payments/:id{[A-Za-z0-9._-]{1,64}}',
  'POST /api/people/:person/card',
  'POST /api/problems',
  'POST /api/problems/checks',
  'POST /api/problems/marks',
  'POST /api/projects',
  'POST /api/projects/:id{[a-z0-9]+}',
  'POST /api/refresh',
  'POST /api/sign-out',
  'POST /api/tasks',
  'POST /api/tasks/:key',
  'POST /api/tasks/:key/comments',
  'POST /api/time-off',
  'POST /api/updates',
  'POST /api/updates/check',
  'POST /api/who',
  'POST /api/workspace/calendar',
  'POST /api/workspace/delete',
  'POST /api/workspace/roles',
  'POST /api/workspace/tracker',
  'POST /api/workspace/work',
  'POST /api/workspaces',
  'POST /api/workspaces/:id{[A-Za-z0-9-]{1,64}}/agent-key',
  'POST /mcp/consent',
  'POST /mcp/register',
  'POST /mcp/token',
  'PUT /api/backup',
  'PUT /api/connections/:grant{[A-Za-z0-9-]{1,64}}',
  'PUT /api/connections/:grant{[A-Za-z0-9-]{1,64}}/places',
  'PUT /api/copy/sign-in',
  'PUT /api/match',
  'PUT /api/members',
  'PUT /api/notes',
  'PUT /api/profile',
  'PUT /api/session',
  'PUT /api/settings',
  'PUT /api/updates/channel',
  'PUT /api/updates/night',
  'PUT /api/workspace',
  'PUT /api/workspaces/:id{[A-Za-z0-9-]{1,64}}/agent-key',
];

/** Every tool an agent is offered, by name. */
const TOOL_NAMES = [
  'add_status',
  'add_time_off',
  'add_type',
  'change_cost',
  'change_payment',
  'change_person',
  'change_project',
  'change_receipt',
  'change_status',
  'change_task',
  'change_time_off',
  'change_type',
  'comment_task',
  'create_project',
  'create_task',
  'decide_time_off',
  'delete_workspace',
  'dismiss_problem',
  'mark_task',
  'match_tracker_person',
  'read_costs',
  'read_payments',
  'read_people',
  'read_plan',
  'read_rate',
  'read_statuses_and_types',
  'read_task',
  'read_tracker_match',
  'read_tracker_projects',
  'read_updates',
  'read_workspaces',
  'record_cost',
  'record_receipt',
  'refresh_plan',
  'remove_cost',
  'remove_receipt',
  'remove_status',
  'remove_type',
  'restore_cost',
  'restore_payment',
  'restore_receipt',
  'say_money_not_come',
  'start_update',
  'switch_check',
  'withdraw_time_off',
];

/**
 * The consent window opened for the app Quillbrook let in: the one answer that tells the name that app gave itself.
 *
 * @remarks
 * A client is looked for in the whole copy by its id, since the workspace it registered in may be gone.
 */
const NAMED_CLIENT = "GET /mcp/consent of Quillbrook's client";

/** Every table that holds a workspace's rows. */
const TABLES = [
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
  'finance',
  'invoices',
  'item_marks',
  'payment_log',
  'payments',
  'person_card_log',
  'person_cards',
  'person_notes',
  'problem_checks',
  'problem_dismissals',
  'profiles',
  'project_log',
  'projects',
  'receipts',
  'settings',
  'task_comments',
  'task_keys',
  'task_links',
  'task_log',
  'task_numbers',
  'task_statuses',
  'task_type_statuses',
  'task_types',
  'tasks',
  'time_off',
  'time_off_log',
  'workspace_former_addresses',
  'workspace_invitations',
  'workspace_log',
  'workspace_members',
  'workspace_role_log',
  'workspace_roles',
  'workspace_visits',
];

/** The status of each answer Acme's person and agent got, by what was asked. */
function makeAcmeStatuses(): Record<string, number> {
  const reads = Object.fromEntries(ROUTES.filter((route) => route.startsWith('GET ')).map((route) => [route, 200]));
  const tools = Object.fromEntries(['tools/list', ...TOOL_NAMES].map((name) => [name, 200]));
  return {
    ...reads,
    ...tools,
    ...{ 'GET /api/tracker/projects': 409 },
    ...{ 'GET /auth/start/:way{[a-z_]{1,32}}': 302, 'GET /auth/back': 302, 'GET /api/connections after': 200 },
    ...{ 'POST /api/who': 200, 'PUT /api/settings': 200, 'POST /api/payments/:id{[A-Za-z0-9._-]{1,64}}': 200 },
    ...{ 'POST /api/costs': 200, 'POST /api/refresh': 409, 'POST /api/errors': 202, 'POST /api/updates/check': 502 },
    ...{ 'PUT /api/updates/channel': 422, 'PUT /api/updates/night': 422 },
    ...{ 'POST /api/projects': 200, 'POST /api/projects/:id{[a-z0-9]+}': 200 },
    ...{ 'GET /api/people/:person/picture': 404, 'PUT /api/profile': 200, 'POST /api/time-off': 200 },
    ...{ 'POST /api/people/:person/card': 200, 'PUT /api/notes': 200 },
    ...{ 'POST /api/problems': 404, 'POST /api/problems/checks': 200, 'POST /api/problems/marks': 200 },
    ...{ 'POST /api/updates': 422, 'PUT /api/members': 200, 'PUT /api/match': 422, 'PUT /api/workspace': 200 },
    ...{ 'POST /api/invitations': 201, 'POST /api/invitations/read': 200, 'POST /api/invitations/accept': 403 },
    ...{ 'POST /api/invitations/accept-open': 403 },
    ...{ 'POST /mcp/register': 201, 'POST /mcp/consent': 200, 'POST /mcp/token': 200 },
    ...{ [NAMED_CLIENT]: 200, 'POST /api/backup': 200, 'PUT /api/backup': 200 },
    ...{ "PUT Quillbrook's grant": 404, "DELETE Quillbrook's grant": 404 },
    ...{ 'PUT /api/connections/:grant{[A-Za-z0-9-]{1,64}}': 200 },
    ...{ "PUT Quillbrook's places": 404, "DELETE Quillbrook's everywhere": 404 },
    ...{ 'PUT /api/connections/:grant{[A-Za-z0-9-]{1,64}}/places': 200 },
    ...{ 'PUT places with Quillbrook': 409 },
    ...{ 'DELETE /api/connections/:grant{[A-Za-z0-9-]{1,64}}/everywhere': 200 },
    ...{ 'POST /api/sign-out': 204, 'POST /api/workspace/delete': 204, 'DELETE /api/workspace/example': 422 },
    ...{ 'POST /api/workspace/calendar': 409, 'GET /api/workspace/calendar': 404, 'POST /api/workspace/tracker': 422 },
    ...{ 'POST /api/workspace/roles': 200, "POST Quillbrook's role": 409, 'POST /api/workspace/work': 200 },
    ...{ 'POST /api/tasks': 200, 'POST /api/tasks/:key': 200, 'POST /api/tasks/:key/comments': 200 },
    ...{ 'GET /api/copy/sign-in': 404, 'GET /auth/trial': 404, 'PUT /api/copy/sign-in': 404 },
    ...{ 'DELETE /api/copy/sign-in/trial': 404, 'DELETE /api/copy/sign-in': 404 },
    ...{ 'POST /api/workspaces/:id{[A-Za-z0-9-]{1,64}}/agent-key': 409 },
    ...{ 'PUT /api/workspaces/:id{[A-Za-z0-9-]{1,64}}/agent-key': 200 },
    ...{ 'DELETE /api/workspaces/:id{[A-Za-z0-9-]{1,64}}/agent-key': 200 },
    ...{ "GET Quillbrook's key": 403, "POST Quillbrook's key": 403, "PUT Quillbrook's key": 403 },
    ...{ "DELETE Quillbrook's key": 403 },
    ...{ 'POST /api/workspaces': 201, 'PUT /api/session to Quillbrook': 403 },
  };
}

test(
  'every route the copy registers and every tool an agent is offered is called as Acme, each answered as it should',
  async () => {
    const run = await crossed();
    assert.deepEqual([run.routes, run.calledRoutes], [ROUTES, ROUTES]);
    assert.deepEqual([run.tools, run.calledTools], [TOOL_NAMES, TOOL_NAMES]);
    assert.deepEqual(run.statuses, makeAcmeStatuses());
  },
  RUN,
);

test(
  "no answer to Acme's person or agent holds anything of Quillbrook's, planted in every workspace table, but its app's name",
  async () => {
    const run = await crossed();
    assert.deepEqual([run.tables, run.emptyBefore], [TABLES, []]);
    assert.deepEqual(run.leaks, [NAMED_CLIENT]);
  },
  RUN,
);

test(
  "Quillbrook's rows stay as they were through Acme's writes and its delete, and Acme's writes land in Acme",
  async () => {
    const run = await crossed();
    assert.deepEqual([run.emptyBefore, run.after], [[], run.before]);
    assert.deepEqual(run.acme, {
      received: ['100.00', '1000.00', '150.00'],
      costs: ['CO-001', 'CO-002'],
      settings: { motto: 'Acme motto' },
      members: ['lee@acme.example', 'omar@acme.example'],
      projects: ['Acme Shop', 'Harbor', 'Pier'],
    });
    assert.deepEqual(run.left, ['Acme Annex', 'Quillbrook Studio']);
  },
  RUN,
);
