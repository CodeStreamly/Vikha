// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The local server's sessions (`GET /api/session`, `POST /api/sign-out`, `apps/gantt/server/src/interface/signIn.ts`)
 * as the page's SessionSource.
 *
 * @remarks
 * `GET /api/session` answers 200 with the person and the ways, or 401 with the ways alone: both are a session. To
 * somebody signed out a copy with no workspace yet adds `empty: true`; one on its own machine `names`, the names entered
 * in it, the first entered first; a missing field is none. At an address no workspace has it answers 404 with
 * `reason: "no-workspace"` and `home`, the copy's own address; to a person not in the workspace at the address, 403 with
 * `reason: "not-a-member"`, the ways and `email`, their account's; to an account or a name in no workspace, 403 with
 * `reason: "no-workspace"`, the ways, `account` (`name`, and `email`, null for a name) and `add`, whether they may make a
 * workspace. At a workspace's own address a 200 and that 403 carry `home` too, kept as `copyAddress`, for there the
 * address is somebody's. On a copy on its own machine that holds a workspace a 200 or a 401 at the copy's own address carries
 * `lead`, the address of the workspace the page goes on to. On a copy on a server whoever is not its owner is also told `copyOwner: false`, in a workspace or in none.
 */
import type {
  Outsider,
  PageSession,
  SessionSource,
  SignedInPerson,
  WaitingAccount,
  WorkspaceRole,
} from '../application/session.ts';
import { rightsOf } from './httpMembers.ts';
import { rolesTold } from './roleAnswer.ts';
import { bodyOf, everyOf, failureOf, fieldOf, isNowhere, isTextOrNull, textOf } from './serverAnswer.ts';
import type { Fetch, Reply } from './serverAnswer.ts';

/** The status of a request from nobody signed in. */
const UNAUTHORIZED = 401;

/** The status to a person not in the workspace at the address, and to somebody in none. */
const FORBIDDEN = 403;

/** The status of a sign-out done. */
const NO_CONTENT = 204;

/** The answer's field of this name, when it lists texts. */
function textsOf(body: unknown, field: string): readonly string[] | null {
  const value = fieldOf(body, field);
  if (!Array.isArray(value)) return null;
  const listed: readonly unknown[] = value;
  const texts = listed.filter((text): text is string => typeof text === 'string');
  return texts.length === listed.length ? texts : null;
}

/**
 * The names a copy on its own machine keeps: none when the answer has no such field, null when it is no list of texts.
 */
function namesOf(body: unknown): readonly string[] | null {
  return fieldOf(body, 'names') === undefined ? [] : textsOf(body, 'names');
}

/** The role, when the answer names one the page knows. */
function roleOf(person: unknown): WorkspaceRole | null {
  const role = fieldOf(person, 'role');
  return role === 'owner' || role === 'member' ? role : null;
}

/** Whether the person makes projects, or the ids of the people who do, as far as the answer says either. */
function makingOf(person: unknown): Pick<SignedInPerson, 'newProjects' | 'projectMakers'> {
  const makers = everyOf(fieldOf(person, 'projectMakers'), (id) => (typeof id === 'string' ? id : null));
  return {
    ...(fieldOf(person, 'newProjects') === true ? { newProjects: true } : {}),
    ...(makers === null ? {} : { projectMakers: makers }),
  };
}

/**
 * The person, when the answer names them with a name, an email or null, a member id or null, a role, and a photo or
 * null.
 *
 * @remarks
 * Rights the page cannot read are none, and so are roles, so it offers nothing the server may refuse.
 */
function personOf(body: unknown): SignedInPerson | null {
  const person = fieldOf(body, 'person');
  const rights = rightsOf(fieldOf(person, 'rights'));
  const [name, email, member, role, picture] = [
    fieldOf(person, 'name'),
    fieldOf(person, 'email'),
    fieldOf(person, 'member'),
    roleOf(person),
    fieldOf(person, 'picture'),
  ];
  if (typeof name !== 'string' || !isTextOrNull(email) || role === null) return null;
  if (!isTextOrNull(member) || !isTextOrNull(picture)) return null;
  return { name, email, member, role, picture, rights, ...(rolesTold(person) ?? {}), ...makingOf(person) };
}

/** The copy's own address, when the answer says no workspace has the one asked at; else null. */
function homeOf(reply: Reply, body: unknown): string | null {
  return isNowhere(reply.status, body) ? textOf(body, 'home') : null;
}

/** Who the answer refuses as not in the workspace at the address, and why; null when it refuses nobody so. */
function outsiderOf(reply: Reply, body: unknown): Outsider | null {
  const [why, email] = [fieldOf(body, 'error'), fieldOf(body, 'email')];
  if (reply.status !== FORBIDDEN || fieldOf(body, 'reason') !== 'not-a-member' || typeof why !== 'string') return null;
  return { email: typeof email === 'string' ? email : null, why };
}

/** Whether the answer is to somebody who is in no workspace. */
function isInNone(reply: Reply, body: unknown): boolean {
  return reply.status === FORBIDDEN && fieldOf(body, 'reason') === 'no-workspace';
}

/** Who in no workspace the answer names, and whether they may make one; null when it does not say so in full. */
function accountOf(body: unknown): WaitingAccount | null {
  const [account, canAdd] = [fieldOf(body, 'account'), fieldOf(body, 'add')];
  const [name, email] = [textOf(account, 'name'), fieldOf(account, 'email')];
  return name === null || !isTextOrNull(email) || typeof canAdd !== 'boolean' ? null : { name, email, canAdd };
}

/**
 * What the answer adds to the person and the ways: that the copy is empty, that who asks is not in the workspace, or
 * who is in none.
 */
function asideOf(reply: Reply, body: unknown): Pick<PageSession, 'isEmpty' | 'outsider' | 'waiting'> {
  const [outsider, waiting] = [outsiderOf(reply, body), isInNone(reply, body) ? accountOf(body) : null];
  if (outsider !== null) return { outsider };
  if (waiting !== null) return { waiting };
  return fieldOf(body, 'empty') === true ? { isEmpty: true } : {};
}

/**
 * That the person or the account is not the copy's owner, when the answer says so, and whether they make workspaces
 * there all the same; nothing otherwise.
 */
function ownerOf(body: unknown): Pick<PageSession, 'isCopyOwner' | 'canMakeWorkspaces'> {
  if (fieldOf(body, 'copyOwner') !== false) return {};
  return { isCopyOwner: false, ...(fieldOf(body, 'add') === true && { canMakeWorkspaces: true }) };
}

/** The copy's own address, when an answer at a workspace's says it; nothing otherwise. */
function copyOf(body: unknown): Pick<PageSession, 'copyAddress'> {
  const copyAddress = textOf(body, 'home');
  return copyAddress === null ? {} : { copyAddress };
}

/** The address of the workspace a page at the copy's own goes on to, when the answer says one; nothing otherwise. */
function leadOf(body: unknown): Pick<PageSession, 'lead'> {
  const lead = textOf(body, 'lead');
  return lead === null ? {} : { lead };
}

/**
 * The person and the ways an answer names.
 *
 * @throws Error with the status, on any answer that names none.
 */
function enteredOf(reply: Reply, body: unknown): PageSession {
  const [ways, names] = [textsOf(body, 'ways'), namesOf(body)];
  const person = reply.ok ? personOf(body) : null;
  const isNobody = reply.status === UNAUTHORIZED || outsiderOf(reply, body) !== null || isInNone(reply, body);
  const isKnown = reply.ok ? person !== null : isNobody;
  if (!isKnown || ways === null || names === null) {
    throw new Error(`The session could not be read: HTTP ${String(reply.status)}`);
  }
  return { person, ways, names, ...asideOf(reply, body), ...copyOf(body), ...leadOf(body), ...ownerOf(body) };
}

/** The session the reply says; rejects with the status on any other answer, and on a body that is not JSON. */
async function sessionOf(reply: Reply): Promise<PageSession> {
  const body: unknown = await reply.json();
  const home = homeOf(reply, body);
  return home === null ? enteredOf(reply, body) : { person: null, ways: [], names: [], home };
}

/** GET /api/session reads the session, POST /api/sign-out ends it. */
export function httpSession(fetchFn: Fetch<'GET' | 'POST'>): SessionSource {
  return {
    read: async () => sessionOf(await fetchFn('/api/session', { method: 'GET', headers: {} })),
    signOut: async (signal) => {
      const reply = await fetchFn('/api/sign-out', { method: 'POST', headers: {}, signal });
      if (reply.status !== NO_CONTENT) throw failureOf(reply.status, await bodyOf(reply));
    },
  };
}
