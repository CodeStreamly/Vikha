// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The connections of outside AI clients in memory, over all of a copy's workspaces, and the clients of one of them.
 *
 * @remarks
 * Each change happens all at once, as the database's transactions do. The first grant of a connection has the
 * connection's own id (`client-2` with the counting secrets), another workspace's that id and the workspace's
 * (`client-2-quill-1`), so a test writes out every id it expects.
 */
import type { PlaceRights, PlacesMove } from '../src/application/accessPorts.ts';
import type { AgentAccessStore, AgentConnections } from '../src/application/ports.ts';
import {
  RENEWED_AGAIN_SECONDS,
  type AgentClient,
  type AgentRights,
  type Connection,
  type Grant,
  type IssuedCode,
  type IssuedToken,
  type KeptCode,
  type KeptToken,
} from '../src/domain/access.ts';
import { replacedBy } from '../src/domain/replacing.ts';

/** A token in memory: as issued, the grants it is kept for, and when it was turned over, or null. */
interface MemoryToken extends IssuedToken {
  grants: readonly string[];
  turnedAt: number | null;
}

/** A grant in memory: as started, whether it was revoked and when it was last used. */
type MemoryGrant = Grant & { isRevoked: boolean; lastUsedAt: number | null };

/** Whether the token was never turned over, or only just. */
function isWorking({ turnedAt }: MemoryToken, at: number): boolean {
  return turnedAt === null || turnedAt > at - RENEWED_AGAIN_SECONDS;
}

/** The grant as the ports give it. */
function plain({ id, workspace, connection, client, rights, resource, connectedAt, person }: MemoryGrant): Grant {
  return { id, workspace, connection, client, rights, resource, connectedAt, person };
}

/** These places as one text, whatever their order. */
function textOf(places: readonly PlaceRights[]): string {
  return JSON.stringify(places.map(({ workspace, rights }) => `${workspace} ${rights}`).sort());
}

/** The clients, codes, grants and tokens in memory, seen from one workspace (`workspace-1`) and from the whole copy. */
export class MemoryAccess implements AgentAccessStore, AgentConnections {
  readonly clients = new Map<string, AgentClient>();
  readonly codes = new Map<string, KeptCode>();
  readonly grants = new Map<string, MemoryGrant>();
  readonly tokens = new Map<string, MemoryToken>();

  /** The clients let into this workspace, over the same memory. */
  in(workspace: string): AgentAccessStore {
    const seen = (id: string): boolean => this.grants.get(id)?.workspace === workspace;
    return {
      addClient: (client) => this.addClient(client),
      revokeGrant: async (id) => seen(id) && this.revokeGrant(id),
      setRights: async (id, rights) => seen(id) && this.setRights(id, rights),
      connections: () => this.#listed(workspace),
    };
  }

  /** The client, or null. */
  client(id: string): Promise<AgentClient | null> {
    return Promise.resolve(this.clients.get(id) ?? null);
  }

  /** Keep the client. */
  addClient(client: AgentClient): Promise<void> {
    this.clients.set(client.id, client);
    return Promise.resolve();
  }

  /** Keep the code, not redeemed, and its client as it is given. */
  keepCode(client: AgentClient, code: IssuedCode): Promise<void> {
    this.clients.set(client.id, client);
    this.codes.set(code.digest, { ...code, isUsed: false });
    return Promise.resolve();
  }

  /** End what the code replaces, start its grants and what goes on, and keep the tokens, unless redeemed. */
  redeem(digest: string, at: number, tokens: readonly IssuedToken[]): Promise<AgentRights[]> {
    const code = this.codes.get(digest);
    if (code?.isUsed !== false || code.places.every(({ rights }) => rights === null)) return Promise.resolve([]);
    this.codes.set(digest, { ...code, isUsed: true });
    const { ended, carried } = replacedBy(
      code,
      this.#live((grant) => grant.client === code.client),
    );
    this.#end((grant) => ended.some(({ id }) => id === grant.id));
    for (const { workspace, rights, person } of code.places) {
      if (rights !== null) this.#start({ ...code, workspace, rights, person, connectedAt: at });
    }
    for (const grant of carried) this.#start({ ...grant, connection: code.connection });
    return Promise.resolve(this.#keep(code.connection, tokens));
  }

  /** The code, or null, as when every workspace was taken out of it. */
  code(digest: string): Promise<KeptCode | null> {
    const kept = this.codes.get(digest);
    return Promise.resolve(kept === undefined || kept.places.length === 0 ? null : kept);
  }

  /** The token with each grant it works for at this moment, or null. */
  token(digest: string, at: number): Promise<KeptToken | null> {
    const kept = this.tokens.get(digest);
    const of = this.grants.get(kept?.grants[0] ?? '');
    if (kept === undefined || of === undefined) return Promise.resolve(null);
    const { connection, client, resource } = of;
    const grants = this.#live((grant) => isWorking(kept, at) && kept.grants.includes(grant.id));
    return Promise.resolve({ kind: kept.kind, expiresAt: kept.expiresAt, connection, client, resource, grants });
  }

  /** Turn the refresh token over and keep the new ones if it still works. */
  rotate(refresh: string, tokens: readonly IssuedToken[], at: number): Promise<AgentRights[]> {
    const kept = this.tokens.get(refresh);
    if (kept === undefined || !isWorking(kept, at)) return Promise.resolve([]);
    kept.turnedAt ??= at;
    return Promise.resolve(this.#keep(this.grants.get(kept.grants[0] ?? '')?.connection ?? '', tokens));
  }

  /** Revoke every grant of the connection. */
  end(connection: string): Promise<void> {
    this.#end((grant) => grant.connection === connection);
    return Promise.resolve();
  }

  /** End the connection, every waiting code of its client and people giving nothing. */
  disconnect(connection: string): Promise<void> {
    this.#dropCodes(
      this.#live((grant) => grant.connection === connection),
      () => true,
    );
    return this.end(connection);
  }

  /** The grant was used at this moment. */
  used({ id }: Pick<Grant, 'id'>, at: number): Promise<void> {
    const grant = this.grants.get(id);
    if (grant !== undefined) grant.lastUsedAt = at;
    return Promise.resolve();
  }

  /** Every live grant of the client. */
  ofClient(client: string): Promise<Grant[]> {
    return Promise.resolve(this.#live((grant) => grant.client === client));
  }

  /** Every live grant of these grants' connections. */
  beside(grants: readonly string[]): Promise<Grant[]> {
    const connections = grants.map((id) => this.grants.get(id)?.connection);
    return Promise.resolve(this.#live((grant) => connections.includes(grant.connection)));
  }

  /** Move the connection unless it stood elsewhere. */
  move({ connection, known, was, to, at }: PlacesMove): Promise<boolean> {
    const live = this.#live((grant) => grant.connection === connection);
    const [first] = live;
    const people = new Map(known.map(({ workspace, person }) => [workspace, person]));
    const stood = live.filter(
      ({ workspace, person }) => person !== null && person.email === people.get(workspace)?.email,
    );
    if (first === undefined || textOf(stood) !== textOf(was)) return Promise.resolve(false);
    const wanted = to.map(({ workspace }) => workspace);
    const isAdded = (workspace: string): boolean =>
      wanted.includes(workspace) && !stood.some((grant) => grant.workspace === workspace);
    this.#dropCodes(stood.filter(({ workspace }) => !wanted.includes(workspace)));
    this.#end(
      ({ id, workspace, connection: its, client, person }) =>
        (its === connection && (wanted.includes(workspace) || stood.some((grant) => grant.id === id))) ||
        (client === first.client && isAdded(workspace) && person?.email === people.get(workspace)?.email),
    );
    const started = to.map(({ workspace, rights }) => {
      const before = stood.find((grant) => grant.workspace === workspace);
      return this.#start({
        ...first,
        connectedAt: at,
        ...before,
        workspace,
        rights,
        person: people.get(workspace) ?? null,
      });
    });
    for (const token of this.tokens.values()) {
      if (live.some(({ id }) => token.grants.includes(id))) {
        token.grants = [...new Set([...token.grants, ...started])];
      }
    }
    return Promise.resolve(true);
  }

  /** Revoke the grant, its person's waiting codes giving nothing there; false when it was not live. */
  revokeGrant(id: string): Promise<boolean> {
    return this.#changed(id, (grant) => {
      this.#dropCodes([grant]);
      grant.isRevoked = true;
    });
  }

  /** Every live grant of the first workspace with its client's name, in the order they started. */
  connections(): Promise<Connection[]> {
    return this.#listed('workspace-1');
  }

  /** Give the live grant these rights; false when it is not live. */
  setRights(id: string, rights: AgentRights): Promise<boolean> {
    return this.#changed(id, (grant) => {
      Object.assign(grant, { rights });
    });
  }

  /** The live grants of the workspace as Settings lists them. */
  #listed(workspace: string): Promise<Connection[]> {
    const live = this.#live((grant) => grant.workspace === workspace);
    return Promise.resolve(
      live.map(({ id, client, connectedAt, rights, person }) => {
        const lastUsedAt = this.grants.get(id)?.lastUsedAt ?? null;
        return { grant: id, name: this.clients.get(client)?.name ?? '', connectedAt, lastUsedAt, rights, person };
      }),
    );
  }

  /** Start a grant in its workspace, its last use kept when it was there before; its id. */
  #start(started: Omit<Grant, 'id'>): string {
    const { workspace, connection, client, rights, resource, connectedAt, person } = started;
    const held = [...this.grants.values()].filter((grant) => grant.connection === connection);
    const before = held.find((grant) => grant.workspace === workspace);
    const id = before?.id ?? (held.length === 0 ? connection : `${connection}-${workspace}`);
    const grant = { id, workspace, connection, client, rights, resource, connectedAt, person };
    this.grants.set(id, { ...grant, isRevoked: false, lastUsedAt: before?.lastUsedAt ?? null });
    return id;
  }

  /** Keep the tokens for each live grant of the connection: their rights. */
  #keep(connection: string, tokens: readonly IssuedToken[]): AgentRights[] {
    const live = this.#live((grant) => grant.connection === connection);
    const grants = live.map((grant) => grant.id);
    for (const token of tokens) this.tokens.set(token.digest, { ...token, grants, turnedAt: null });
    return live.map((grant) => grant.rights);
  }

  /** The live grants this tells. */
  #live(is: (grant: MemoryGrant) => boolean): Grant[] {
    return [...this.grants.values()].filter((grant) => !grant.isRevoked && is(grant)).map(plain);
  }

  /** Revoke the grants this tells. */
  #end(is: (grant: MemoryGrant) => boolean): void {
    for (const grant of this.grants.values()) if (is(grant)) grant.isRevoked = true;
  }

  /** Take the workspace of each of these grants, or whichever `isOut` tells, out of its client's and person's codes not redeemed yet. */
  #dropCodes(grants: readonly Grant[], isOut = (grant: Grant, id: string): boolean => grant.workspace === id): void {
    for (const code of this.codes.values()) {
      const places = code.places.filter(
        ({ workspace, person }) =>
          !grants.some(
            (grant) => grant.client === code.client && isOut(grant, workspace) && grant.person?.email === person?.email,
          ),
      );
      if (!code.isUsed) this.codes.set(code.digest, { ...code, places });
    }
  }

  /** Change the live grant of this id; false when there is none. */
  #changed(id: string, change: (grant: MemoryGrant) => void): Promise<boolean> {
    const grant = this.grants.get(id);
    if (grant === undefined || grant.isRevoked) return Promise.resolve(false);
    change(grant);
    return Promise.resolve(true);
  }
}
