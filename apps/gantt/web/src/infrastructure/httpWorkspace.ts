// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The copy's workspace endpoint (`POST /api/workspace/delete`, `apps/gantt/server/src/interface/workspace.ts`) as
 * the page's WorkspaceServer.
 *
 * @remarks
 * `{name}` answers 204 once deleted; the server refuses with 400 (a malformed body), 401 (signed out), 403 (not the
 * owner) or 422 (another name, no workspace) and `{error}`, which is a {@link RequestRefusedError} with its reason.
 */
import { RequestRefusedError, type WorkspaceServer } from '../application/ports.ts';
import { fieldOf, jsonRequest, type Fetch, type Reply } from './serverAnswer.ts';

/** The answer once the workspace is deleted. */
const DELETED = 204;

/** The statuses the server refuses a delete with, saying why. */
const REFUSED = new Set([400, 401, 403, 422]);

/** Why the server did not delete: its refusal with its reason, else the status, carrying why the body was unreadable. */
async function failureOf(reply: Reply): Promise<Error> {
  const status = `HTTP ${String(reply.status)}`;
  let body: unknown;
  try {
    body = await reply.json();
  } catch (unreadable: unknown) {
    return new Error(status, { cause: unreadable });
  }
  const said = fieldOf(body, 'error');
  return REFUSED.has(reply.status) && typeof said === 'string' ? new RequestRefusedError(said) : new Error(status);
}

/** POST deletes the workspace named. */
export function httpWorkspace(fetchFn: Fetch<'POST'>): WorkspaceServer {
  return {
    remove: async (name: string) => {
      const reply = await fetchFn('/api/workspace/delete', jsonRequest('POST', { name }));
      if (reply.status !== DELETED) throw await failureOf(reply);
    },
  };
}
