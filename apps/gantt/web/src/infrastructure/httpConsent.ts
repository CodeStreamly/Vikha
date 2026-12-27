// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The copy's consent endpoint (`GET` and `POST /mcp/consent`, `apps/gantt/server/src/interface/consent.ts`) as the
 * consent window's ConsentServer.
 *
 * @remarks
 * `GET /mcp/consent?<the request>` answers `{client: {name}, person, places, workspace}`, the person `{name, email}` or
 * null and `places` the workspaces entered in this browser, or refuses with 400 or 401 and `{error, error_description}`;
 * `POST /mcp/consent` with `{request, answer, workspaces: [{id, rights}]}` answers `{redirect}`, or refuses with 400 and
 * `{error, redirect}`, or with 409 and `{error, workspaces}` when the workspaces changed since they were shown, which is a
 * {@link ChoiceChangedError} with them as they are. Either answers 403 `{error}` to a person who is not in the
 * workspace. Any other refusal is a {@link RequestRefusedError} with what the server says and,
 * when it names one, where the client waits.
 */
import { RequestRefusedError } from '../application/ports.ts';
import { ChoiceChangedError } from '../application/consent.ts';
import type { ConsentAnswer, ConsentAsk, ConsentServer } from '../application/consent.ts';
import { everyOf, fieldOf, jsonRequest, namedOf, oneOf, readRequest, textOf } from './serverAnswer.ts';
import type { Fetch, Reply } from './serverAnswer.ts';

/** The statuses of a request the server refuses: a bad one, one from a client it does not know, and one of a person not in the workspace. */
const REFUSED = new Set([400, 401, 403]);

/** The status of an Allow whose workspaces changed since they were shown. */
const CHANGED = 409;

/** The rights a client can have in a workspace. */
const RIGHTS = ['read', 'propose'] as const;

/** A workspace entered in this browser, as the window draws it; null when the value names none. */
function placeOf(value: unknown): ConsentAsk['workspaces'][0] | null {
  const named = namedOf(value);
  const role = textOf(value, 'role');
  return (
    named && {
      ...named,
      ...{ logo: textOf(value, 'logo'), email: textOf(value, 'email'), person: textOf(value, 'person') },
      ...(role === null ? {} : { role }),
      expired: fieldOf(value, 'expired') === true,
      ...(fieldOf(value, 'off') === 'role' ? { off: 'role' as const } : {}),
      rights: oneOf(RIGHTS, fieldOf(value, 'rights')),
    }
  );
}

/** The body of a reply, read as JSON; rejects with the status, and why it could not be read, when it is not JSON. */
async function bodyOf(reply: Reply): Promise<unknown> {
  try {
    return await reply.json();
  } catch (unreadable: unknown) {
    throw new Error(`HTTP ${String(reply.status)}`, { cause: unreadable });
  }
}

/** The answer's body when the server took the request; rejects with its refusal or the status. */
async function takenBody(reply: Reply): Promise<unknown> {
  const body = await bodyOf(reply);
  if (reply.ok) return body;
  const said = fieldOf(body, 'error_description') ?? fieldOf(body, 'error');
  const back = fieldOf(body, 'redirect');
  const places = reply.status === CHANGED ? everyOf(fieldOf(body, 'workspaces'), placeOf) : null;
  if (places !== null) throw new ChoiceChangedError(String(said), places);
  if (REFUSED.has(reply.status) && typeof said === 'string') {
    throw new RequestRefusedError(said, typeof back === 'string' ? back : null);
  }
  throw new Error(`HTTP ${String(reply.status)}`);
}

/** Who is signed in, when the answer names them: their email null when they entered by name. */
function personOf(body: unknown): ConsentAsk['person'] {
  const person = fieldOf(body, 'person');
  const [name, email] = [fieldOf(person, 'name'), fieldOf(person, 'email')];
  return typeof name === 'string' ? { name, email: typeof email === 'string' ? email : null } : null;
}

/** What the window shows, when the answer holds the client's name and readable workspaces. */
function askOf(body: unknown): ConsentAsk | null {
  const client = textOf(fieldOf(body, 'client'), 'name');
  const workspaces = everyOf(fieldOf(body, 'places'), placeOf);
  if (client === null || workspaces === null) return null;
  return { client, person: personOf(body), workspaces, workspace: textOf(body, 'workspace') };
}

/** GET asks what to show for the request; POST gives the person's answer. */
export function httpConsent(fetchFn: Fetch<'GET' | 'POST'>): ConsentServer {
  return {
    ask: async (request: string) => {
      const reply = await fetchFn(`/mcp/consent${request}`, readRequest('GET'));
      const asked = askOf(await takenBody(reply));
      if (asked === null) throw new Error(`HTTP ${String(reply.status)}`);
      return asked;
    },
    answer: async (request: string, answer: ConsentAnswer) => {
      const reply = await fetchFn('/mcp/consent', jsonRequest('POST', { request, ...answer }));
      const redirect = fieldOf(await takenBody(reply), 'redirect');
      if (typeof redirect !== 'string') throw new Error(`HTTP ${String(reply.status)}`);
      return redirect;
    },
  };
}
