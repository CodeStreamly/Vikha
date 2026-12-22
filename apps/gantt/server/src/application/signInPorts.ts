// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What signing a person in needs: the sign-in server (`ports.ts` hands it on), and the copy's door. */
import type { Newcomer } from '../domain/demo.ts';
import type { Team } from '../domain/team.ts';
import type { WorkspaceRole } from '../domain/workspace.ts';

/** A signed-in session: the tokens the sign-in server gave, never shown to the page. */
export interface Session {
  /** The short-lived token each request is checked with. */
  readonly access: string;
  /** The token that gets a new access token once that one has expired. */
  readonly refresh: string;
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
 * Why there is no session: `reason` is for the person; `why` marks the one refusal the copy's owner can lift, an
 * address known as another account's.
 */
export interface NotSignedIn {
  readonly ok: false;
  readonly reason: string;
  readonly why?: 'address of another account';
}

/** What came of a sign-in: a session, or the reason there is none. */
export type Exchanged = { readonly ok: true; readonly session: Session } | NotSignedIn;

/** What came of a sign-in the copy let in: the session and whose it is, or the reason there is none. */
export type Finished = { readonly ok: true; readonly session: Session; readonly person: SignedIn } | NotSignedIn;

/**
 * The copy's sign-in server and the ways it is set up to sign a person in.
 *
 * @remarks
 * A way is a provider's name as the server's settings give it (`google`, `apple`...): the core passes it on and never
 * names one, so another way is one more setting, not a change here.
 */
export interface Identities {
  /** The ways a person may sign in with, as the page offers them; none when sign-in is not set up. */
  ways(): readonly string[];
  /** Where to send the browser to sign in this way; the answer comes back to `back` with a code for this challenge. */
  startUrl(way: string, back: string, asked: SignInAsked): string;
  /** The session for the code the answer brought, proven by what the sign-in was begun with. */
  exchange(answer: SignInAnswer, proof: SignInProof): Promise<Exchanged>;
  /** The person whose access token this is, checked with the server; null when it refuses the token. */
  person(access: string): Promise<SignedIn | null>;
  /** A new session for the refresh token; null when the server refuses it (signed out, used, expired). */
  renew(refresh: string): Promise<Session | null>;
  /** End the session at the server, so neither of its tokens works again. */
  end(access: string): Promise<void>;
}

/** Who may sign in with the copy's own client: the accounts of one company, by its domain, or any account. */
type SignInAudience = { readonly kind: 'company'; readonly domain: string } | { readonly kind: 'anyone' };

/** The copy's own client at the provider that signs its people in. */
export interface CopyClient {
  readonly id: string;
  readonly audience: SignInAudience;
  /** The client's secret, opened at each call: a client written out or logged holds none. */
  secret(): string;
}

/** Where the copy keeps its own client: one, or none while sign-in with it is off. */
export interface CopyClients {
  /** The client kept; null when none is. */
  kept(): Promise<CopyClient | null>;
  /** Keep this client in place of the one kept, saying who set it. */
  keep(client: CopyClient, by: string): Promise<void>;
}

/** An account as a session of the copy's own keeps it: its id at the provider is the person, its email may change. */
export type SessionPerson = Pick<SignedIn, 'id' | 'email' | 'name' | 'picture' | 'domain'>;

/** A session of the copy's own: whose it is, and when it ends unless used, in seconds since the epoch. */
export interface OwnSession {
  readonly person: SessionPerson;
  readonly endsAt: number;
}

/**
 * The sessions of a copy that signs its people in itself, and the account each address belongs to.
 *
 * @security every session's token - kept only as its digest, so what is kept opens no session
 */
export interface SignInSessions {
  /** Keep the session, those ended by `now` dropped; false, and nothing kept, when its address is another account's. */
  begin(digest: string, session: OwnSession, now: number): Promise<boolean>;
  /** The session with this digest; null when none is kept or it ended by `now`. */
  live(digest: string, now: number): Promise<OwnSession | null>;
  /** Let the session end at `endsAt` instead; false when none is kept or it ended by `now`. */
  extend(digest: string, endsAt: number, now: number): Promise<boolean>;
  /** End the session; nothing when none is kept. */
  end(digest: string): Promise<void>;
}

/** The copy as signing in meets it: its first workspace's team, whether it is empty, who belongs, and who comes in. */
export interface Door {
  /** The team people are admitted by. */
  team(): Promise<Team>;
  /** Whether the copy holds no workspace, so the first person in makes one. */
  isEmpty(): boolean;
  /** The newcomer into an empty copy gets a workspace as its owner; false when the copy holds one already. */
  welcome(newcomer: Newcomer): Promise<boolean>;
  /** Whether the person belongs to any of the copy's workspaces, as its rights guard lets them in. */
  belongs(email: string): Promise<boolean>;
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
  /** Every name kept, the first entered first. */
  all(): Promise<KeptName[]>;
}
