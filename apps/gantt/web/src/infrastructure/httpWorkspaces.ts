// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The local server's workspace switcher (`GET` and `POST /api/workspaces`, `GET /api/workspaces/address`,
 * `PUT /api/session`, `apps/gantt/server/src/interface/switcher.ts`) as the page's WorkspaceSource.
 *
 * @remarks
 * The list answers 200 `{"workspaces": [...]}`, refused whole when it holds a row the page cannot read; a row says
 * whose it is (`email`, or `person` for one entered by name), how many are in it (`members`) and the day the person
 * last signed in there (`lastIn`), each null when not known, and in the open one's row, to its owner, whether it is the
 * copy's last (`last`); a switch answers 200 and an add 201 with `{"workspace": {"id", "name"}, "url"}`, the workspace
 * opened and the address it opens at, `url` only where the copy gives its workspaces addresses (#385), as in each row
 * of the list; whether an address is free answers 200 `{"ok": true}` or `{"ok": false}`. An add at an address not
 * available answers 409; any other refusal (400, 401, 403, 422) rejects with the server's `error`.
 */
import {
  AddressTakenError,
  type AskedWorkspace,
  type WorkspaceRow,
  type WorkspaceSource,
} from '../application/workspaces.ts';
import { ROLE_WORDS } from '../application/members.ts';
import { answered, fieldOf, isTextOrNull, jsonRequest, listedIn, namedOf, oneOf, readRequest } from './serverAnswer.ts';
import type { Fetch, Reply } from './serverAnswer.ts';

/** What a row shows of its workspace: its id and name, its icon as text or null; null when not. */
function markOf(value: unknown): Pick<WorkspaceRow, 'id' | 'name' | 'logo'> | null {
  const [named, logo] = [namedOf(value), fieldOf(value, 'logo')];
  return named === null || !isTextOrNull(logo) ? null : { ...named, logo };
}

/** Whose a row is: the account's address and the name entered, each as text or null; null when not. */
function whoseOf(value: unknown): Pick<WorkspaceRow, 'email' | 'person'> | null {
  const [email, person] = [fieldOf(value, 'email'), fieldOf(value, 'person')];
  return isTextOrNull(email) && isTextOrNull(person) ? { email, person } : null;
}

/** A day as the server writes it, `YYYY-MM-DD`. */
const DAY = /^\d{4}-\d{2}-\d{2}$/u;

/** How many are in a row's workspace and the day the person last came in, each null when not known; null when not. */
function comingsOf(value: unknown): Pick<WorkspaceRow, 'members' | 'lastIn'> | null {
  const [members, lastIn] = [fieldOf(value, 'members'), fieldOf(value, 'lastIn')];
  if (members !== null && typeof members !== 'number') return null;
  if (!isTextOrNull(lastIn) || (lastIn !== null && !DAY.test(lastIn))) return null;
  return { members, lastIn };
}

/** Whether a row's workspace is the copy's last, nothing when the row does not say; null when not a yes or a no. */
function lastOf(value: unknown): Pick<WorkspaceRow, 'last'> | null {
  const last = fieldOf(value, 'last');
  if (last === undefined) return {};
  return typeof last === 'boolean' ? { last } : null;
}

/**
 * What a row says of its workspace and the person in it, every part of it; null when one part is not as it should be.
 */
function shownOf(value: unknown): Omit<WorkspaceRow, 'role' | 'url' | 'current' | 'expired'> | null {
  const [mark, whose, comings, last] = [markOf(value), whoseOf(value), comingsOf(value), lastOf(value)];
  if (mark === null || whose === null || comings === null || last === null) return null;
  return { ...mark, ...whose, ...comings, ...last };
}

/**
 * The row, when it shows its workspace, the address it opens at or none, a role the page knows or null, and both flags.
 */
function rowOf(value: unknown): WorkspaceRow | null {
  const [shown, current, expired] = [shownOf(value), fieldOf(value, 'current'), fieldOf(value, 'expired')];
  const said = fieldOf(value, 'role');
  const role = oneOf(ROLE_WORDS, said);
  if (shown === null || (role === null && said !== null)) return null;
  if (typeof current !== 'boolean' || typeof expired !== 'boolean') return null;
  if (!isAddressOrNone(fieldOf(value, 'url'))) return null;
  return { ...shown, role, url: addressIn(value), current, expired };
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
export async function openedAt(reply: Reply): Promise<string | null> {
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

/**
 * The address of the workspace the reply says it made and opened, as `openedAt` gives it; one not available rejects as
 * that.
 */
async function made(reply: Reply): Promise<string | null> {
  if (reply.status !== TAKEN) return openedAt(reply);
  const reason = fieldOf(await reply.json(), 'error');
  throw new AddressTakenError(typeof reason === 'string' ? reason : `HTTP ${String(TAKEN)}`);
}

/** GET /api/workspaces lists, PUT /api/session switches, POST adds, GET /api/workspaces/address asks. */
export function httpWorkspaces(fetchFn: Fetch<'GET' | 'PUT' | 'POST'>): WorkspaceSource {
  return {
    list: async () => listedIn(await fetchFn('/api/workspaces', readRequest('GET')), 'workspaces', rowOf),
    open: async (id) => openedAt(await fetchFn('/api/session', jsonRequest('PUT', { workspace: id }))),
    add: async ({ name, address, start, person }: AskedWorkspace) =>
      made(await fetchFn('/api/workspaces', jsonRequest('POST', { name, address, start, person }))),
    isFree: async (address) => {
      const asked = `/api/workspaces/address?address=${encodeURIComponent(address)}`;
      return (await answered(await fetchFn(asked, readRequest('GET')), isSaid)).ok;
    },
  };
}
