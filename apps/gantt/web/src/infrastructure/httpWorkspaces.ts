// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The local server's workspace switcher (`GET` and `POST /api/workspaces`, `PUT /api/session`,
 * `apps/gantt/server/src/interface/switcher.ts`) as the page's WorkspaceSource.
 *
 * @remarks
 * The list answers 200 `{"workspaces": [...]}`, refused whole when it holds a row the page cannot read; a switch
 * answers 200 and an add 201 with `{"workspace": {"id", "name"}, "url"}`, the workspace opened and the address it opens
 * at, `url` only where the copy gives its workspaces addresses (#385); any refusal (400, 401, 403, 422) rejects with the
 * server's `error`.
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

/**
 * The address of the workspace the reply says it opened, null when it gives none; rejects with the server's reason or
 * the status when it names no workspace.
 */
async function opened(reply: Reply): Promise<string | null> {
  const answer = await answered(
    reply,
    (said): said is object => namedOf(fieldOf(said, 'workspace')) !== null && isAddressOrNone(fieldOf(said, 'url')),
  );
  const url = fieldOf(answer, 'url');
  return typeof url === 'string' ? url : null;
}

/** Whether this is an address the page may go to, over https, or none. */
function isAddressOrNone(value: unknown): boolean {
  return value === undefined || (typeof value === 'string' && value.startsWith('https://'));
}

/** GET /api/workspaces lists, PUT /api/session switches, POST /api/workspaces adds. */
export function httpWorkspaces(fetchFn: Fetch<'GET' | 'PUT' | 'POST'>): WorkspaceSource {
  return {
    list: async () => listedIn(await fetchFn('/api/workspaces', readRequest('GET')), 'workspaces', rowOf),
    open: async (id) => opened(await fetchFn('/api/session', jsonRequest('PUT', { workspace: id }))),
    add: async (name) => opened(await fetchFn('/api/workspaces', jsonRequest('POST', { name }))),
  };
}
