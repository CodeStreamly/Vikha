// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * How a copy signs people in and asks accounts for their calendars, by its environment and the client it keeps of its
 * own: over the sign-in server the environment names, else over that client; the members it lets in; and whose the
 * consent kept beside the server is.
 */
import type { Kysely } from 'kysely';
import { z } from 'zod';
import type { SeatsRead } from './application/listPorts.ts';
import type { OwnSignIn } from './application/ownSignIn.ts';
import type { CalendarAccounts, ErrorReporter, Identities, MembersStore } from './application/ports.ts';
import { SignInService } from './application/signIn.ts';
import type { Door } from './application/signInPorts.ts';
import type { SignInSetup } from './application/signInSetup.ts';
import { TeamAccess } from './application/teamAccess.ts';
import type { CopyWorkspace } from './application/workspace.ts';
import type { SignInNow } from './domain/accountAlone.ts';
import { isLocalHost, returnAddresses } from './domain/copyAddress.ts';
import { hostsWithin, type PatternScope } from './domain/hostPatterns.ts';
import { originOf, roleIn, type Workspace } from './domain/workspace.ts';
import { portOf, sealerOf, value, type Env } from './environment.ts';
import { DbMembers } from './infrastructure/database/members.ts';
import type { Database } from './infrastructure/database/schema.ts';
import type { DbWorkspaces } from './infrastructure/database/workspaces.ts';
import { ownSignInOver, signInSetupOver } from './infrastructure/ownSignIn.ts';
import { NodeSecrets } from './infrastructure/secrets.ts';
import { SupabaseIdentities, type SupabaseAuth } from './infrastructure/supabase/identities.ts';
import { logLine } from './interface/log.ts';
import type { Lock } from './interface/services.ts';

/** Where the sign-in server is, by the environment; null when it names none. */
export function signInAuth(env: Env): SupabaseAuth | null {
  const browser = value(env, 'VIKHA_SIGN_IN_URL');
  if (browser === '') return null;
  const ways = value(env, 'VIKHA_SIGN_IN_WAYS')
    .split(',')
    .map((way) => way.trim());
  const server = value(env, 'VIKHA_SIGN_IN_SERVER_URL', browser);
  return { browser, server, key: value(env, 'VIKHA_SIGN_IN_KEY'), ways: ways.filter((way) => way !== '') };
}

/** Which of the two words the environment says by this name, the second when unset; a RangeError for any other. */
function wordOf<Word extends string>(env: Env, name: string, words: readonly [Word, Word]): Word {
  const given = value(env, name, words[1]);
  const word = words.find((one) => one === given);
  if (word === undefined) throw new RangeError(`${name} is ${words.join(' or ')}, not ${given}`);
  return word;
}

/** The patterns that count (`WORKSPACE_ADDRESSES`), all when unset. */
function patternScopeOf(env: Env): PatternScope {
  return wordOf(env, 'WORKSPACE_ADDRESSES', ['local', 'all']);
}

/**
 * The host names the copy answers besides its own machine's (`ALLOWED_HOSTS`), in lower case, and the patterns among
 * them that count.
 */
export function hostsOf(env: Env): string[] {
  const hosts = value(env, 'ALLOWED_HOSTS').split(',');
  const listed = hosts.map((host) => host.trim().toLowerCase()).filter((host) => host !== '');
  return hostsWithin(listed, patternScopeOf(env));
}

/** The shortest password of a lock: nothing counts the tries, so one a person makes up would be found by trying. */
const SHORTEST = 20;

/**
 * The lock on the whole copy: `VIKHA_LOCK_LOGIN` and `VIKHA_LOCK_PASSWORD`; null when neither is set.
 *
 * @throws an Error when only one of them is, or the password is short, rather than leave the copy open.
 */
export function lockOf(env: Env): Lock | null {
  const lock = { login: value(env, 'VIKHA_LOCK_LOGIN'), password: value(env, 'VIKHA_LOCK_PASSWORD') };
  if (lock.login === '' && lock.password === '') return null;
  if (lock.login === '' || lock.password === '') {
    throw new Error('a lock needs both VIKHA_LOCK_LOGIN and VIKHA_LOCK_PASSWORD');
  }
  if (lock.password.length >= SHORTEST) return lock;
  throw new Error(`VIKHA_LOCK_PASSWORD is ${String(SHORTEST)} characters or more, better made than thought up`);
}

/**
 * Whether anybody a way of signing in vouches for comes into the copy and makes workspaces of their own (`VIKHA_SIGN_UP`).
 *
 * @throws a RangeError for a word that is neither, rather than leave the copy open or shut by a slip.
 */
export function isSignUpOpen(env: Env): boolean {
  return wordOf(env, 'VIKHA_SIGN_UP', ['open', 'invited']) === 'open';
}

/** An address of a mailbox. */
const ADDRESS = z.email();

/**
 * The account the environment names as the copy's owner (`VIKHA_COPY_OWNER`), in lower case; null when it names nobody,
 * and the copy is then its first workspace's owner's.
 *
 * @throws an Error for what is no address, which is not repeated, and when a copy with an open sign-up names nobody:
 * whoever made its first workspace would own it.
 */
export function namedOwnerOf(env: Env): string | null {
  const given = value(env, 'VIKHA_COPY_OWNER').trim().toLowerCase();
  if (given === '' && isSignUpOpen(env))
    throw new Error('VIKHA_SIGN_UP=open needs VIKHA_COPY_OWNER, the owner’s email');
  if (given === '') return null;
  if (!ADDRESS.safeParse(given).success) throw new RangeError('VIKHA_COPY_OWNER is an email address');
  return given;
}

/** Who comes into the copy, and whose it is, as its environment says. */
export function signUpOf(env: Env): { readonly isSignUpOpen: boolean; readonly namedOwner: string | null } {
  return { isSignUpOpen: isSignUpOpen(env), namedOwner: namedOwnerOf(env) };
}

/** Whether the copy is on its own machine: every host name it answers is local (`interface/hosts.ts`). */
export function isOnOwnMachine(env: Env): boolean {
  return hostsOf(env).every(isLocalHost);
}

/**
 * Whom the copy's sign-in lets in now: whom the client in use does, while its secret can be read; anyone where the
 * environment names a sign-in server that signs in with Google, whose accounts the copy cannot tell apart before.
 */
function audienceNow(env: Env, own: Pick<OwnSignIn, 'inUse'>): SignInNow['audience'] {
  const auth = signInAuth(env);
  if (auth !== null) return auth.ways.includes('google') ? { kind: 'anyone' } : null;
  const client = own.inUse();
  return client === null || client.secret() === null ? null : client.audience;
}

/** How the copy signs people in at each call: where it is, and whom it lets in. */
export function signInNowOf(env: Env, own: Pick<OwnSignIn, 'inUse'>): () => SignInNow {
  const isLocal = isOnOwnMachine(env);
  return () => ({ isOnOwnMachine: isLocal, audience: audienceNow(env, own) });
}

/** The members and the roles in the database, what a role opens that is not known told in the log. */
export function membersOf(db: Kysely<Database>): DbMembers {
  return new DbMembers(db, (line) => {
    logLine('warn', line);
  });
}

/** The team's access of each workspace held, entered by the copy's sign-in as it stands at each call; by its seats when they are read. */
export function teamOver(
  env: Env,
  { own, reporter }: { readonly own: Pick<OwnSignIn, 'inUse'>; readonly reporter: ErrorReporter },
  members: MembersStore,
): (held: CopyWorkspace, seats?: SeatsRead) => TeamAccess {
  const ways = { signInNow: signInNowOf(env, own), reporter };
  return (held, seats) => new TeamAccess(held, members, { ...ways, seats });
}

/** What the copy brings to a client of its own: on its machine it is answered at `VIKHA_PORT` (its port by default). */
function ownParts(env: Env, reporter: ErrorReporter): Parameters<typeof ownSignInOver>[1] {
  const addresses = returnAddresses(hostsOf(env), value(env, 'VIKHA_PORT', String(portOf(env))));
  return { sealer: sealerOf(env), reporter, addresses };
}

/** Signing in with the client the copy keeps of its own. */
export function ownSignIn(env: Env, db: Kysely<Database>, reporter: ErrorReporter): Promise<OwnSignIn> {
  return ownSignInOver(db, ownParts(env, reporter));
}

/** Setting up the client the copy keeps of its own, this one in use; null where a sign-in server signs people in. */
export function signInSetupFor(
  env: Env,
  db: Kysely<Database>,
  { own, reporter }: { readonly own: OwnSignIn; readonly reporter: ErrorReporter },
): SignInSetup | null {
  return signInAuth(env) === null ? signInSetupOver(db, ownParts(env, reporter), own) : null;
}

/**
 * Sign-in over the sign-in server the environment names, else over the copy's own client; null, and the copy served on
 * its own host names only, without either.
 */
export function signInFor(env: Env, door: Door, own: Identities | null = null): SignInService | null {
  const auth = signInAuth(env);
  const identities = auth === null ? own : new SupabaseIdentities(auth);
  return identities === null ? null : new SignInService(identities, new NodeSecrets(), door);
}

/** The accounts let in to their calendars with the copy's own client as it is now; none where a sign-in server signs people in. */
export function accountsOver(env: Env, own: OwnSignIn): () => CalendarAccounts | null {
  return () => (signInAuth(env) === null ? own.calendars() : null);
}

/** Where the PM's consent to read the calendars is kept. */
export function tokenFile(env: Env): string {
  return value(env, 'GOOGLE_CALENDAR_TOKEN_FILE', '/secrets/google-calendar-token.json');
}

/** The copy the consent is kept beside: its environment, its workspaces, and whether the one asked about is its first. */
interface ConsentGround {
  readonly env: Env;
  readonly store: Pick<DbWorkspaces, 'isFirstEver'>;
  readonly isFirst: boolean;
}

/** Whether a workspace somebody made is the copy's owner's: the named one's, else the first the copy ever held. */
async function isCopyOwners({ env, store }: ConsentGround, { id, settings }: Workspace): Promise<boolean> {
  const named = namedOwnerOf(env);
  return named === null ? store.isFirstEver(id) : roleIn(settings, named) === 'owner';
}

/**
 * The consent this workspace may read its calendar with, as the path of its file; null when it was given for another.
 *
 * @remarks
 * The file names nobody, so what the copy keeps tells whose it is: whoever runs the server gave it for the workspace
 * the environment speaks for, or for that of the copy's owner. Where the environment names the owner, a workspace
 * somebody made is asked whether it is theirs; where it names nobody, whether it is the first the copy ever held: one
 * made first after that was deleted may be somebody else's. Any other connects its calendar in its settings
 * (`application/workspaceCalendar.ts`).
 *
 * @security the calendars of whoever runs the server - read only for the workspace their consent was given for, never
 *   for one beside the copy's first or for one somebody else made
 */
export async function calendarConsent(ground: ConsentGround, workspace: Workspace): Promise<string | null> {
  if (!ground.isFirst) return null;
  const isTheirs = originOf(workspace.settings) === 'environment' || (await isCopyOwners(ground, workspace));
  return isTheirs ? tokenFile(ground.env) : null;
}
