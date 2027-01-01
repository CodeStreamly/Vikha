// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What letting outside AI clients and people in needs from outside: the store, secrets, now and marks; `ports.ts` hands them on. */
import type {
  AgentClient,
  AgentRights,
  Connection,
  Grant,
  GrantPerson,
  IssuedCode,
  IssuedToken,
  KeptCode,
  KeptToken,
  UsedGrant,
} from '../domain/access.ts';

/** The outside AI clients let into one workspace: the clients it keeps, and their grants there. */
export interface AgentAccessStore {
  /** Keep a client that registered; one kept already stays as it is. */
  addClient(client: AgentClient): Promise<void>;
  /**
   * End the grant with every token of it, and what a code of its client and person that waits to be redeemed would give
   * in the workspace; false when no grant of this id was live.
   */
  revokeGrant(id: string): Promise<boolean>;
  /** Every live grant with its client's name, the oldest first. */
  connections(): Promise<Connection[]>;
  /** Give the live grant these rights; false when no grant of this id is live. */
  setRights(id: string, rights: Connection['rights']): Promise<boolean>;
}

/** What a client may do in one workspace. */
export interface PlaceRights {
  readonly workspace: string;
  readonly rights: AgentRights;
}

/**
 * Another set of workspaces for a live connection: who acts in each workspace they know, where the client stood there
 * by what they saw, and where it works from now on.
 *
 * @remarks
 * What is known holds every workspace of the other two. A workspace of the connection that is not known stays as it is.
 */
export interface PlacesMove {
  readonly connection: string;
  readonly known: readonly { readonly workspace: string; readonly person: GrantPerson }[];
  readonly was: readonly PlaceRights[];
  readonly to: readonly PlaceRights[];
  /** When it is made, in seconds since the epoch. */
  readonly at: number;
}

/** Somebody in a workspace, by the address their grants there name them by. */
export interface PersonIn {
  readonly workspace: string;
  readonly email: string;
}

/** The connections of outside AI clients over all of the copy's workspaces, each with its codes and tokens (as digests). */
export interface AgentConnections {
  /** The client with this id, whichever workspace keeps it; null when none registered with the copy by it. */
  client(id: string): Promise<AgentClient | null>;
  /** Keep a one-time code just issued, and its client in each workspace the code is for. */
  keepCode(client: AgentClient, code: IssuedCode): Promise<void>;
  /** The code with this digest, redeemed or not; null when none was issued. */
  code(digest: string): Promise<KeptCode | null>;
  /**
   * Let the client into the workspaces of the code and keep its first tokens there, at once: the rights it has in each.
   *
   * @remarks
   * What the same client had there by the same people ends, in the workspaces it leaves too, and what else the people
   * who let it in gave those connections goes on in the new one; what anybody else gave stays as it is
   * (`domain/replacing.ts`). No rights, changing nothing, if the code was redeemed or lets the client in nowhere any
   * more.
   */
  redeem(code: string, at: number, tokens: readonly IssuedToken[]): Promise<AgentRights[]>;
  /**
   * The token with this digest, with each grant it works for at this moment; null when none was issued.
   *
   * @remarks
   * A refresh token turned over works on for `RENEWED_AGAIN_SECONDS`, counted from the renewal that began them, and
   * after them while no token it was turned into was used.
   */
  token(digest: string, at: number): Promise<KeptToken | null>;
  /**
   * Turn the refresh token over at this moment and keep the new ones in each workspace its connection works in, at
   * once: its rights there; none, keeping nothing, if it works no more.
   *
   * @remarks
   * Turned over again after `RENEWED_AGAIN_SECONDS`, it revokes what it was turned into before, which reached nobody,
   * and they begin anew.
   */
  rotate(refresh: string, tokens: readonly IssuedToken[], at: number): Promise<AgentRights[]>;
  /** An access token called for the first time, at this moment: its client has it. */
  arrived(access: string, at: number): Promise<void>;
  /** End the connection: every grant of it, in every workspace. */
  end(connection: string): Promise<void>;
  /** End it as its person asks: no code of theirs for the client that waits to be redeemed lets it in anywhere either. */
  disconnect(connection: string): Promise<void>;
  /** A token called the MCP entry for this grant at this moment. */
  used(grant: Pick<Grant, 'id' | 'workspace'>, at: number): Promise<void>;
  /** Every live grant of this client, whoever allowed it. */
  ofClient(client: string): Promise<Grant[]>;
  /** Every live grant of the connections these grants are of. */
  beside(grants: readonly string[]): Promise<Grant[]>;
  /** Every live grant of the connections one of these people let into their workspace, the first started first. */
  letInBy(people: readonly PersonIn[]): Promise<UsedGrant[]>;
  /**
   * Move the live connection to this set of workspaces, at once; false, changing nothing, when it stood elsewhere or one
   * of them is gone.
   *
   * @remarks
   * What the same client had by the same person in a workspace added ends; a code that waits gives nothing in one taken
   * out.
   */
  move(asked: PlacesMove): Promise<boolean>;
}

/** Which of the copy's workspaces the agents' keys are of, and its oldest one. */
export interface AgentWorkspaces {
  /** The id of the workspace whose agent key is kept as this digest; null when none is. */
  of(digest: string): Promise<string | null>;
  /** The id of the copy's oldest workspace, whoever made it; null when the copy holds none. */
  oldest(): Promise<string | null>;
}

/** Unguessable values and their one-way digests. */
export interface Secrets {
  /** A new random id, a UUID. */
  id(): string;
  /** A new secret of 256 random bits, URL-safe. */
  secret(): string;
  /** The SHA-256 of the text, in hex: the form a code or a token is kept in. */
  digest(text: string): string;
  /** The PKCE S256 challenge of a verifier: the base64url of its SHA-256. */
  challenge(verifier: string): string;
}

/** Now, as a moment. */
export interface Moment {
  /** Seconds since the epoch, whole. */
  seconds(): number;
}

/** The copy's mark of what the state of a sign-in holds, so only a state this copy made leads anywhere. */
export interface ReturnMarks {
  /** This copy's mark of the text. */
  markReturn(text: string): string;
  /** Whether this is the copy's mark of the text. */
  isReturnMark(text: string, mark: string): boolean;
}
