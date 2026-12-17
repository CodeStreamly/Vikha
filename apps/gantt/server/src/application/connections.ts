// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The copy's connected AI clients, as Settings → Connections shows them: listed, given other rights, disconnected.
 *
 * @remarks
 * A client's rights are read from its grant on every call, so a change holds for the tokens it already has, and a
 * disconnected client's tokens are refused from the next call on.
 */
import type { AgentRights, Connection } from '../domain/access.ts';
import { AgentAccess, type AccessParts } from './access.ts';
import type { AgentAccessStore } from './ports.ts';
import { TokenService } from './tokens.ts';
import { NotFoundError } from './money.ts';

/** Listing, changing and disconnecting the clients the copy let in. */
export class Connections {
  readonly #store: AgentAccessStore;

  /** Over this store. */
  constructor(store: AgentAccessStore) {
    this.#store = store;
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
}

/** Every use case of letting AI clients in, over the same store, secrets and clock. */
export function agentAccessOver(parts: AccessParts): {
  readonly access: AgentAccess;
  readonly tokens: TokenService;
  readonly connections: Connections;
} {
  return { access: new AgentAccess(parts), tokens: new TokenService(parts), connections: new Connections(parts.store) };
}
