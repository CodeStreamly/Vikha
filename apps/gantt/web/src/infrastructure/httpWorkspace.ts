// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The copy's workspace endpoint (`POST /api/workspace/delete`, `apps/gantt/server/src/interface/workspace.ts`) as
 * the page's WorkspaceServer.
 *
 * @remarks
 * `{name, "tell": "last"}` answers `{last}` once deleted: whether the copy holds no other workspace then. The server
 * refuses with 400 (a malformed body), 401 (signed out), 403 (not the owner) or 422 (another name, no workspace) and
 * `{error}`, which is a {@link RequestRefusedError} with its reason. An address that is no workspace's any more answers
 * 404 with `reason: "no-workspace"`: there is nothing left to delete.
 */
import { RequestRefusedError, type WorkspaceServer } from '../application/ports.ts';
import { answered, bodyOf, fieldOf, isNowhere, jsonRequest, type Fetch } from './serverAnswer.ts';

/** The statuses the server refuses a delete with, saying why. */
const REFUSED = new Set([400, 401, 403, 422]);

/** Why the server did not delete: its refusal with its reason, else the status, carrying why the body was unreadable. */
function failureOf(status: number, body: unknown): Error {
  const said = fieldOf(body, 'error');
  if (REFUSED.has(status) && typeof said === 'string') return new RequestRefusedError(said);
  return new Error(`HTTP ${String(status)}`, { cause: fieldOf(body, 'unreadable') });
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

/** POST deletes the workspace named; null when the address asked at is no workspace's. */
export function httpWorkspace(fetchFn: Fetch<'POST'>): WorkspaceServer {
  return {
    remove: async (name: string) => {
      const reply = await fetchFn('/api/workspace/delete', jsonRequest('POST', { name, tell: 'last' }));
      if (reply.ok) return (await answered(reply, isDeleted)).last;
      const body = await bodyOf(reply);
      if (isNowhere(reply.status, body)) return null;
      throw failureOf(reply.status, body);
    },
  };
}
