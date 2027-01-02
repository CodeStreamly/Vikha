// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What signing a person in needs: the sign-in server (`ports.ts` hands it on), and the copy's door. */
import type { SignInReturns } from './signInReturns.ts';
import type { Team } from '../domain/team.ts';
import type { InvitationRefusal } from '../domain/invitation.ts';
import type { Workspace, WorkspaceRole } from '../domain/workspace.ts';

/** A signed-in session: the tokens the sign-in server gave, never shown to the page. */
export interface Session {
  /** The short-lived token each request is checked with. */
  readonly access: string;
  /** The token that gets a new access token once that one has expired. */
  readonly refresh: string;
}

/** What a request carries of a session: either token may be missing. */
export interface Carried {
  readonly access?: string | undefined;
  readonly refresh?: string | undefined;
}

/** Told a session the moment the server renewed it, before anything after that may fail: only the new pair works now. */
export type Renewing = (renewed: Session) => void;

/** Who a request comes from, and the new session when the old one had to be renewed. */
export interface Known {
  readonly person: SignedIn;
  readonly renewed: Session | null;
}

/** Who a live session's account is, and whether it is in a workspace of the copy. */
export interface Standing extends Known {
  readonly isIn: boolean;
}

/** A person as the sign-in server knows them. */
export interface SignedIn {
  readonly id: string;
  readonly email: string;
  /** The name the person's account gives; their email when it gives none. */
  readonly name: string;
  /** The address of the account's photo; null when it gives none. */
  readonly picture: string | null;
  /** Whether the provider vouches that the email is the person's. */
  readonly emailVerified: boolean;
  /** The company domain the account belongs to (a hosted account); null for a personal one. */
  readonly domain: string | null;
  /** The ways the person has signed in through, as the server names them (`google`, or `email` for a password). */
  readonly ways: readonly string[];
}

/** What a begun sign-in proves its answer by, kept in the browser's own cookie until the answer comes back. */
export interface SignInProof {
  /** The PKCE verifier: only this browser can use the code. */
  readonly verifier: string;
  /** What the provider hands back with the code: the answer is to a sign-in this browser began. */
  readonly state: string;
  /** What the provider signs into the person's token: the token was made for this sign-in. */
  readonly nonce: string;
}

/** What a sign-in is begun with: the proof as the provider may see it, the verifier only as its challenge. */
export interface SignInAsked {
  readonly challenge: string;
  readonly state: string;
  readonly nonce: string;
}

/** What the browser brought back from a sign-in, and the address the provider sent it to, without its query. */
export interface SignInAnswer {
  readonly code: string;
  /** The state handed back; empty when the answer has none. */
  readonly state: string;
  readonly back: string;
}

/**
 * Why there is no session: `reason` is for the person; `why` marks a refusal about the account's address, known as
 * another account's or not vouched for by the provider; `invitation` why the one they came with lets them in no more,
 * or not them; `account` the address of the account refused, where another account is what mends it; `stranger` that of
 * an account in no workspace of the copy.
 */
export interface NotSignedIn {
  readonly ok: false;
  readonly reason: string;
  readonly why?: 'address of another account' | 'address not vouched for';
  readonly invitation?: InvitationRefusal;
  readonly account?: string;
  readonly stranger?: string;
}

/** What came of a sign-in: a session, or the reason there is none. */
export type Exchanged = { readonly ok: true; readonly session: Session } | NotSignedIn;

/** What came of a sign-in the copy let in: the session and whose it is, or the reason there is none. */
export type Finished = { readonly ok: true; readonly session: Session; readonly person: SignedIn } | NotSignedIn;

/** The copy's own word on a person the provider proved: why they may not come in; null when they are admitted. */
export type Admission = (person: SignedIn) => Promise<NotSignedIn | null>;

/**
 * A way into the copy for somebody who belongs nowhere in it yet: `admits` is asked before anything is kept of them,
 * `enters` lets them in once they have a session.
 */
export interface Entrance {
  readonly admits: Admission;
  readonly enters: Admission;
}

/**
 * The copy's sign-in server and the ways it is set up to sign a person in.
 *
 * @remarks
 * A way is a provider's name as the server's settings give it (`google`, `apple`...): the core passes it on and never
 * names one, so another way is one more setting, not a change here.
 */
export interface Identities {
  /** The one address its answers come to; null when each comes to the address its sign-in began at. */
  readonly returns: SignInReturns | null;
  /** The ways a person may sign in with, as the page offers them; none when sign-in is not set up. */
  ways(): readonly string[];
  /** Where to send the browser to sign in this way; the answer comes back to `back` with a code for this challenge. */
  startUrl(way: string, back: string, asked: SignInAsked): string;
  /**
   * The session for the code the answer brought, proven by what the sign-in was begun with.
   *
   * @remarks
   * A server that keeps more of a person than their session asks `admission` first and keeps nothing of one refused;
   * any other may leave it, since a session of someone not admitted is ended at once.
   */
  exchange(answer: SignInAnswer, proof: SignInProof, admission: Admission): Promise<Exchanged>;
  /** The person whose access token this is, checked with the server; null when it refuses the token. */
  person(access: string): Promise<SignedIn | null>;
  /** A new session for the refresh token; null when the server refuses it (signed out, used, expired). */
  renew(refresh: string): Promise<Session | null>;
  /** End the session at the server, so neither of its tokens works again. */
  end(access: string): Promise<void>;
}

/** Who may sign in with the copy's own client: the accounts of one company, by its domain, or any account. */
type ClientAudience = { readonly kind: 'company'; readonly domain: string } | { readonly kind: 'anyone' };

/** The copy's own client at the provider that signs its people in, as it is kept. */
export interface KeptClient {
  readonly id: string;
  readonly audience: ClientAudience;
  /**
   * The client's secret, opened at each call, so a client written out or logged holds none; null, which is reported
   * once, when the copy's key no longer opens its seal.
   */
  secret(): string | null;
}

/** An account as a session of the copy's own keeps it: its id at the provider is the person, its email may change. */
export type SessionPerson = Pick<SignedIn, 'id' | 'email' | 'name' | 'picture' | 'domain'>;

/** A session of the copy's own: whose it is, and when it ends unless used, in seconds since the epoch. */
export interface OwnSession {
  readonly person: SessionPerson;
  readonly endsAt: number;
}

/** A session as it begins: also the client that gives it. */
export interface BegunSession extends OwnSession {
  readonly client: string;
}

/** What came of beginning a session: anything but `begun` kept nothing. */
export type Beginning = 'begun' | 'address of another account' | 'client gone';

/**
 * The sessions of a copy that signs its people in itself, and the account each address belongs to.
 *
 * @security every session's token - kept only as its digest, so what is kept opens no session
 */
export interface SignInSessions {
  /** The account this address is known as; null when it is nobody's yet. */
  accountWith(email: string): Promise<string | null>;
  /**
   * Keep the session, those ended by `now` dropped, unless its address is another account's or its client is not the
   * one kept now.
   */
  begin(digest: string, session: BegunSession, now: number): Promise<Beginning>;
  /** The session with this digest; null when none is kept or it ended by `now`. */
  live(digest: string, now: number): Promise<OwnSession | null>;
  /** Let the session end at `endsAt` instead; false when none is kept or it ended by `now`. */
  extend(digest: string, endsAt: number, now: number): Promise<boolean>;
  /** End the session; nothing when none is kept. */
  end(digest: string): Promise<void>;
}

/**
 * The copy as signing in meets it: its first workspace's team, whether anybody may come in, who belongs or is invited,
 * and who comes in.
 */
export interface Door {
  /** The workspace held now; null when it holds none. */
  held(): Workspace | null;
  /** The team people are admitted by. */
  team(): Promise<Team>;
  /**
   * Whether somebody of no workspace comes in, to make one: the copy holds none at all, so theirs is its first, or its
   * sign-up is open.
   */
  isOpen(): Promise<boolean>;
  /**
   * Whether the person belongs to any of the copy's workspaces, as its rights guard lets them in: the one with the id
   * `at`, where one is given, is looked at first, and alone when they are in it.
   */
  belongs(email: string, at?: string | null): Promise<boolean>;
  /** Whether an open invitation into any of the copy's workspaces waits for the person. */
  isInvited(email: string): Promise<boolean>;
  /** A member came in: the first one into a workspace with no owner becomes it. */
  enter(email: string): Promise<void>;
  /** The person's role in the workspace, by their email. */
  roleOf(email: string): WorkspaceRole;
}

/**
 * The copy's mark of a name a browser keeps: only this copy gives it, so a name sign-in holds only in the copy that
 * made it, and a copy installed anew at the same address does not know the browser.
 */
export interface NameMarks {
  /** This copy's mark of the name. */
  mark(name: string): string;
}

/** A name a copy on its own machine was entered by, as first spelt, and the address the person by it is known by. */
export interface KeptName {
  readonly name: string;
  readonly email: string;
}

/** The names a copy on its own machine was entered by (#379), each under its key (`domain/enteredNames.ts`). */
export interface EnteredNames {
  /** The name kept under this key; null when it was never entered. */
  byKey(key: string): Promise<KeptName | null>;
  /** Keep the name under this key with its address: null, and nothing kept, when the key or the address is taken. */
  keep(key: string, entered: KeptName): Promise<KeptName | null>;
  /** Keep the name with this address no more; nothing when none has it. */
  drop(email: string): Promise<void>;
  /** Every name kept, the last used first; those never used after them, the first entered first. */
  all(): Promise<KeptName[]>;
}
