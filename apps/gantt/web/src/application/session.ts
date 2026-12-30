// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Who uses the page: the person signed in, or the ways to sign in when nobody is.
 *
 * @remarks
 * On its own machine a copy also offers the way `name`: on the first visit the person types a name (`who.ts`), and
 * the server names them from then on, as it names a person signed in.
 */
import type { WorkspaceRole as KeptRole } from '../../../design-system/index.d.ts';
import { orReported } from './fallback.ts';
import type { ErrorReporter } from './ports.ts';
import type { TeamRights } from './teamPorts.ts';

/** What a person is in the workspace: its owner, or a member of its team. */
export type WorkspaceRole = 'owner' | 'member';

/**
 * The person signed in: their name, email (null when they entered by name), their id in the team (null when the team
 * has nobody with that email), their role in the workspace, their account's photo (null when it has none, or they
 * entered by name), what they may do in the workspace (null when they are in none) and, only for one who may, that they
 * make projects in it, as the server says it.
 */
export interface SignedInPerson {
  readonly name: string;
  readonly email: string | null;
  readonly member: string | null;
  readonly role: WorkspaceRole;
  readonly picture: string | null;
  readonly rights: TeamRights | null;
  /** The workspace's roles they are told of; absent from a server that keeps none. */
  readonly roles?: KeptRole[];
  readonly newProjects?: true;
  /** For one who makes none: the ids of the team's people who do; absent when the server names nobody to ask. */
  readonly projectMakers?: readonly string[];
}

/**
 * A person signed in, at the address of a workspace they are not in: their account's email, null for a name, and why.
 */
export interface Outsider {
  readonly email: string | null;
  readonly why: string;
}

/**
 * Somebody in no workspace of the copy, an account signed in (#388) or a name entered (no email, #386), and whether they
 * may make one here.
 */
export interface WaitingAccount {
  readonly name: string;
  readonly email: string | null;
  readonly canAdd: boolean;
}

/**
 * The session as the server tells it: the person signed in or null, the ways this copy signs in by, and the names
 * entered in a copy on its own machine, the first entered first (none elsewhere, or before the first).
 *
 * @remarks
 * `home` is there only when no workspace has the address opened: the copy's own address, where the start page is;
 * `isEmpty` only to somebody signed out of a copy with no workspace yet, whose maker will own it; `outsider` only
 * when whoever asks is signed in but not in the workspace at the address; `waiting` only when they are in no workspace
 * at all; `copyAddress`, the copy's own too, only at a workspace's address, to a person in it and to somebody in none; `lead` only at the copy's own address on its own machine, the
 * address of the workspace its pages go on to; `isCopyOwner` only on a copy on a server, to whoever is not its owner,
 * and `canMakeWorkspaces` beside it only where they make workspaces of their own all the same (#394).
 */
export interface PageSession {
  readonly person: SignedInPerson | null;
  readonly ways: readonly string[];
  readonly names: readonly string[];
  readonly home?: string;
  readonly copyAddress?: string;
  readonly lead?: string;
  readonly isEmpty?: true;
  readonly outsider?: Outsider;
  readonly waiting?: WaitingAccount;
  readonly isCopyOwner?: false;
  readonly canMakeWorkspaces?: true;
}

/** The session of somebody who is signed in, or entered by name. */
export interface OwnSession extends PageSession {
  readonly person: SignedInPerson;
}

/** The session of somebody who is in no workspace. */
export interface WaitingSession extends PageSession {
  readonly waiting: WaitingAccount;
}

/** The server's sessions (`/api/session`, `/api/sign-out`). */
export interface SessionSource {
  /** The session; rejects when the server cannot be reached or answers something else. */
  read(): Promise<PageSession>;
  /** End the session; rejects when the server refuses, or as the request failed, aborted by `signal` too. */
  signOut(signal: AbortSignal): Promise<void>;
}

/** No sign-in: what the page goes on with when the session cannot be read. */
const NO_SIGN_IN: PageSession = { person: null, ways: [], names: [] };

/**
 * The session, or no sign-in once a failure to read it is reported.
 *
 * @remarks
 * The plan's own request then says what is wrong with the server; the page never hangs on the sign-in screen.
 */
export async function readSession(source: SessionSource, reporter: ErrorReporter): Promise<PageSession> {
  return (await orReported(() => source.read(), reporter, { action: 'read the session' })) ?? NO_SIGN_IN;
}

/**
 * Whether the page offers what only the copy's owner does: updating the copy.
 *
 * @remarks
 * The server refuses everybody else, whatever the page offers.
 */
export function canManageCopy({ isCopyOwner }: Pick<PageSession, 'isCopyOwner'>): boolean {
  return isCopyOwner !== false;
}

/** Whether the page offers making a workspace: to the copy's owner, and to whoever is told they make their own there. */
export function makesWorkspaces(session: Pick<PageSession, 'isCopyOwner' | 'canMakeWorkspaces'>): boolean {
  return canManageCopy(session) || session.canMakeWorkspaces === true;
}

/** Whether the page shows the sign-in instead of the plan: nobody is signed in and the copy signs in somehow. */
export function mustSignIn(session: PageSession): boolean {
  return session.person === null && session.ways.length > 0;
}
