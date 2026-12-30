// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A workspace's connected AI clients, as Settings → Connections shows them: listed, given other rights, disconnected
 * there, and moved between the workspaces of the person who let them in.
 *
 * @remarks
 * A client's rights are read from its grant on every call, so a change holds for the tokens it already has, and a
 * disconnected client's tokens are refused from the next call on, or go on in the workspaces it still works in.
 */
import type { AgentRights, Connection, Grant, UsedGrant } from '../domain/access.ts';
import { AgentAccess, type AccessParts } from './access.ts';
import type { PersonIn, PlacesMove } from './accessPorts.ts';
import type { AgentAccessStore, AgentConnections, Moment } from './ports.ts';
import { TokenService } from './tokens.ts';
import { NotFoundError } from './money.ts';

/** Listing, changing and disconnecting the clients let into a workspace, and moving one between workspaces. */
export class Connections {
  readonly #store: AgentAccessStore;
  readonly #whole: AgentConnections;
  readonly #moment: Moment;

  /** Over the workspace's store, the copy's connections and now. */
  constructor({ store, whole, moment }: Pick<AccessParts, 'store' | 'whole' | 'moment'>) {
    [this.#store, this.#whole, this.#moment] = [store, whole, moment];
  }

  /** Every connected client, the first connected first. */
  async list(): Promise<Connection[]> {
    return this.#store.connections();
  }

  /**
   * Give the connected client of this grant these rights.
   *
   * @throws NotFoundError when no client is connected by this grant.
   */
  async change(grant: string, rights: AgentRights): Promise<void> {
    if (!(await this.#store.setRights(grant, rights))) throw new NotFoundError(grant);
  }

  /**
   * Disconnect the client of this grant: every token of it stops working.
   *
   * @throws NotFoundError when no client is connected by this grant.
   */
  async revoke(grant: string): Promise<void> {
    if (!(await this.#store.revokeGrant(grant))) throw new NotFoundError(grant);
  }

  /** Every live grant of the connections these grants are of, in whichever workspaces. */
  beside(grants: readonly string[]): Promise<Grant[]> {
    return this.#whole.beside(grants);
  }

  /** Every live grant of the connections one of these people let into their workspace; nothing is read for nobody. */
  letInBy(people: readonly PersonIn[]): Promise<UsedGrant[]> {
    return people.length === 0 ? Promise.resolve([]) : this.#whole.letInBy(people);
  }

  /** Move a connection to another set of workspaces, at once; false, changing nothing, when it stood elsewhere. */
  move(asked: Omit<PlacesMove, 'at'>): Promise<boolean> {
    return this.#whole.move({ ...asked, at: this.#moment.seconds() });
  }

  /** End a connection in every workspace it works in: every token of it, and its person's every code that waits, stops working. */
  end(connection: string): Promise<void> {
    return this.#whole.disconnect(connection);
  }
}

/** Every use case of letting AI clients in, over the same store, secrets and clock. */
export function agentAccessOver(parts: AccessParts): {
  readonly access: AgentAccess;
  readonly tokens: TokenService;
  readonly connections: Connections;
} {
  return { access: new AgentAccess(parts), tokens: new TokenService(parts), connections: new Connections(parts) };
}
