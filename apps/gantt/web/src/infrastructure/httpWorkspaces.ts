// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The local server's workspace switcher (`GET` and `POST /api/workspaces`, `PUT /api/session`,
 * `apps/gantt/server/src/interface/switcher.ts`) as the page's WorkspaceSource.
 *
 * @remarks
 * The list answers 200 `{"workspaces": [...]}`, refused whole when it holds a row the page cannot read; a switch
 * answers 200 and an add 201 with `{"workspace": {"id", "name"}}`, the workspace opened; any refusal (400, 401, 403,
 * 422) rejects with the server's `error`.
 */
import type { WorkspaceRow, WorkspaceSource } from '../application/workspaces.ts';
import { ROLES } from './httpMembers.ts';
import { answered, fieldOf, isTextOrNull, jsonRequest, listedIn, namedOf, oneOf, readRequest } from './serverAnswer.ts';
import type { Fetch, Reply } from './serverAnswer.ts';

/** The row, when it names the workspace, its address as text or null, a role the page knows or null, and both flags. */
function rowOf(value: unknown): WorkspaceRow | null {
  const [named, email, current, expired] = [
    namedOf(value),
    fieldOf(value, 'email'),
    fieldOf(value, 'current'),
    fieldOf(value, 'expired'),
  ];
  const said = fieldOf(value, 'role');
  const role = oneOf(ROLES, said);
  if (named === null || !isTextOrNull(email) || (role === null && said !== null)) return null;
  if (typeof current !== 'boolean' || typeof expired !== 'boolean') return null;
  return { ...named, email, role, current, expired };
}

/** Done when the reply says which workspace it opened; else rejects with the server's reason or the status. */
async function opened(reply: Reply): Promise<void> {
  await answered(reply, (answer): answer is object => namedOf(fieldOf(answer, 'workspace')) !== null);
}

/** GET /api/workspaces lists, PUT /api/session switches, POST /api/workspaces adds. */
export function httpWorkspaces(fetchFn: Fetch<'GET' | 'PUT' | 'POST'>): WorkspaceSource {
  return {
    list: async () => listedIn(await fetchFn('/api/workspaces', readRequest('GET')), 'workspaces', rowOf),
    open: async (id) => opened(await fetchFn('/api/session', jsonRequest('PUT', { workspace: id }))),
    add: async (name) => opened(await fetchFn('/api/workspaces', jsonRequest('POST', { name }))),
  };
}
