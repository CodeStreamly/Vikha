// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace's roles at the local server (`POST /api/workspace/roles`, `apps/gantt/server/src/interface/roles.ts`) as
 * the page's RolesStore.
 */
import { RoleChangedError, RoleRefusedError, type RolesStore } from '../application/roles.ts';
import { roleIn } from './roleAnswer.ts';
import { bodyOf, failureOf, fieldOf, jsonRequest, textOf, type Fetch } from './serverAnswer.ts';

/** Why a role was not saved: changed since it was opened, refused with its kind, else as every other answer says it. */
function refusalOf(status: number, body: unknown): Error {
  const [failure, kind] = [failureOf(status, body), textOf(body, 'kind')];
  if (kind === null) return failure;
  if (kind === 'changed') return new RoleChangedError(failure.message, roleIn(fieldOf(body, 'now')));
  return new RoleRefusedError(failure.message, { kind, field: textOf(body, 'field') });
}

/** The roles over HTTP: each change posted, the role after it answered. */
export function httpRoles(fetchFn: Fetch<'POST'>): RolesStore {
  return {
    change: async (asked) => {
      const reply = await fetchFn('/api/workspace/roles', jsonRequest('POST', asked));
      const body = await bodyOf(reply);
      const kept = reply.ok ? roleIn(fieldOf(body, 'role')) : null;
      if (kept === null) throw refusalOf(reply.status, body);
      return kept;
    },
  };
}
