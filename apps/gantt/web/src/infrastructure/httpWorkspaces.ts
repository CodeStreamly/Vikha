// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The local server's workspace switcher (`GET` and `POST /api/workspaces`, `GET /api/workspaces/address`,
 * `PUT /api/session`, `apps/gantt/server/src/interface/switcher.ts`) as the page's WorkspaceSource.
 *
 * @remarks
 * The list answers 200 `{"workspaces": [...]}`, refused whole when it holds a row the page cannot read; a switch
 * answers 200 and an add 201 with `{"workspace": {"id", "name"}, "url"}`, the workspace opened and the address it opens
 * at, `url` only where the copy gives its workspaces addresses (#385), as in each row of the list; whether an address is
 * free answers 200 `{"ok": true}` or `{"ok": false}`. An add at an address not available answers 409; any other refusal
 * (400, 401, 403, 422) rejects with the server's `error`.
 */
import {
  AddressTakenError,
  type AskedWorkspace,
  type WorkspaceRow,
  type WorkspaceSource,
} from '../application/workspaces.ts';
import { ROLES } from './httpMembers.ts';
import { answered, fieldOf, isTextOrNull, jsonRequest, listedIn, namedOf, oneOf, readRequest } from './serverAnswer.ts';
import type { Fetch, Reply } from './serverAnswer.ts';

/** The row, when it names the workspace, its account as text or null, the address it opens at or none, a role the page knows or null, and both flags. */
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
  if (!isAddressOrNone(fieldOf(value, 'url'))) return null;
  return { ...named, email, role, url: addressIn(value), current, expired };
}

/** The address an answer gives a workspace; null when it gives none. */
function addressIn(value: unknown): string | null {
  const url = fieldOf(value, 'url');
  return typeof url === 'string' ? url : null;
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
  return addressIn(answer);
}

/** Whether this is an address the page may go to, over https, or none. */
function isAddressOrNone(value: unknown): boolean {
  return value === undefined || (typeof value === 'string' && value.startsWith('https://'));
}

/** The status of an add at an address that is not available. */
const TAKEN = 409;

/** The answer about an address, with the server's reason when it refused. */
interface AddressAnswer {
  error?: string;
  ok: boolean;
}

/** Whether the answer says if an address is free. */
function isSaid(answer: Partial<AddressAnswer>): answer is AddressAnswer {
  return typeof answer.ok === 'boolean';
}

/** The address of the workspace the reply says it made and opened, as `opened` gives it; one not available rejects as that. */
async function made(reply: Reply): Promise<string | null> {
  if (reply.status !== TAKEN) return opened(reply);
  const reason = fieldOf(await reply.json(), 'error');
  throw new AddressTakenError(typeof reason === 'string' ? reason : `HTTP ${String(TAKEN)}`);
}

/** GET /api/workspaces lists, PUT /api/session switches, POST adds, GET /api/workspaces/address asks. */
export function httpWorkspaces(fetchFn: Fetch<'GET' | 'PUT' | 'POST'>): WorkspaceSource {
  return {
    list: async () => listedIn(await fetchFn('/api/workspaces', readRequest('GET')), 'workspaces', rowOf),
    open: async (id) => opened(await fetchFn('/api/session', jsonRequest('PUT', { workspace: id }))),
    add: async ({ name, address, start }: AskedWorkspace) =>
      made(await fetchFn('/api/workspaces', jsonRequest('POST', { name, address, start }))),
    isFree: async (address) => {
      const asked = `/api/workspaces/address?address=${encodeURIComponent(address)}`;
      return (await answered(await fetchFn(asked, readRequest('GET')), isSaid)).ok;
    },
  };
}
