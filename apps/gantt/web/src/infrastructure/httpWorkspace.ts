// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The copy's workspace endpoint (`POST /api/workspace/delete`, `apps/gantt/server/src/interface/workspace.ts`) as
 * the page's WorkspaceServer.
 *
 * @remarks
 * `{name, "tell": "last"}` answers `{last}` once deleted: whether the copy holds no other workspace then. The server
 * refuses with 400 (a malformed body), 401 (signed out), 403 (not the owner) or 422 (another name, no workspace) and
 * `{error}`, which is a {@link RequestRefusedError} with its reason.
 */
import { RequestRefusedError, type WorkspaceServer } from '../application/ports.ts';
import { answered, fieldOf, jsonRequest, type Fetch, type Reply } from './serverAnswer.ts';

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

/** What the server says once the workspace is deleted. */
interface Deleted {
  readonly last: boolean;
  readonly error?: string;
}

/** Whether the answer says what the copy holds now. */
function isDeleted(answer: Partial<Deleted>): answer is Deleted {
  return typeof answer.last === 'boolean';
}

/** POST deletes the workspace named. */
export function httpWorkspace(fetchFn: Fetch<'POST'>): WorkspaceServer {
  return {
    remove: async (name: string) => {
      const reply = await fetchFn('/api/workspace/delete', jsonRequest('POST', { name, tell: 'last' }));
      if (!reply.ok) throw await failureOf(reply);
      return (await answered(reply, isDeleted)).last;
    },
  };
}
