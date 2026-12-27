// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Settings → Connections: the AI clients connected to the copy, their rights, and disconnecting one.
 *
 * @remarks
 * GanttApp shows the copy's MCP address and the clients (`mcp`), and reports the whole next state when a person
 * changes a client's rights or disconnects one (`onMcpSave`); the keeper turns that state into the server's calls,
 * one after another. The address is at the copy's own wherever the page is, for a client let into one workspace is
 * refused at another's. GanttApp follows a later `mcp`, so the page is drawn without waiting for the clients.
 */
import type { McpClient, McpState } from '../../../design-system/index.d.ts';
import { NoAccessError } from './noAccess.ts';
import type { ClientRights, Connection, ErrorReporter } from './ports.ts';
import { Serial } from '@vikha/domain';

/** The connected clients, and the copy's own address when the page is at a workspace's (else null: the page is at it). */
export interface ConnectedClients {
  readonly clients: readonly Connection[];
  readonly home: string | null;
}

/** The AI clients connected to the copy, kept by the server; each call resolves to the clients after it. */
export interface ConnectionsStore {
  /** The connected clients; rejects when the server cannot be reached. */
  list(): Promise<ConnectedClients>;
  /** Give the client these rights; rejects when no client is connected by that id or the server refused. */
  change(id: string, rights: ClientRights): Promise<ConnectedClients>;
  /** Disconnect the client: its tokens stop working at once; rejects as `change` does. */
  revoke(id: string): Promise<ConnectedClients>;
}

/**
 * A connected client as GanttApp shows it: by the name it registered with, and who allowed it.
 *
 * @remarks
 * The kind is always `other`: the name is the client's own word, never checked, and GanttApp shows Vikha's own label in
 * place of the name for a known kind, which would vouch for a name anyone can give.
 *
 * @knownIssue design - ClientRows writes « · » and the account after every client's name, so a client nobody is named
 * for ends with a bare « · »; an `other` client is to go by its name alone when it has no account (#269)
 */
function shown(connection: Connection): McpClient {
  return {
    id: connection.id,
    client: 'other',
    name: connection.name,
    account: connection.allowedBy ?? '',
    at: connection.connectedAt,
    last: connection.lastUsedAt,
    rights: connection.rights,
  };
}

/** What a person asks of one client: the rights it is to have, or null to disconnect it. */
interface ClientChange {
  readonly id: string;
  readonly rights: ClientRights | null;
}

/** What `next` changes of these clients: one missing from it is disconnected, one whose rights differ is given them. */
function changesTo(clients: readonly Connection[], next: McpState): ClientChange[] {
  return clients.flatMap(({ id, rights }) => {
    const found = next.clients.find((client) => client.id === id);
    const after = found === undefined ? null : (found.rights ?? rights);
    return after === rights ? [] : [{ id, rights: after }];
  });
}

/** The clients the server keeps, read and changed one call after another, the last list it answered remembered. */
export class ConnectionsKeeper {
  readonly #store: ConnectionsStore;
  readonly #origin: string;
  #kept: ConnectedClients = { clients: [], home: null };
  readonly #calls = new Serial();

  /** A keeper over the store, for a page at `origin`. */
  constructor(store: ConnectionsStore, origin: string) {
    this.#store = store;
    this.#origin = origin;
  }

  /** The address and the connected clients, once the changes before it are made; rejects when the server cannot be reached. */
  read(): Promise<McpState> {
    return this.#calls.run(async () => {
      this.#kept = await this.#store.list();
      return this.#state();
    });
  }

  /**
   * Change what `next` changes of the clients GanttApp shows, once the calls before it are done: a client whose rights
   * differ is given them, a client missing from it is disconnected.
   *
   * @remarks
   * `next` is compared with the clients as they are now, not once its turn comes: a client let in or changed while it
   * waits differs from `next` without the person having touched it. Every state read or saved is to be drawn at once,
   * so those are the clients GanttApp shows. Resolves to the clients as the server kept them; rejects with the
   * server's refusal, the clients kept until then remembered.
   */
  save(next: McpState): Promise<McpState> {
    const changes = changesTo(this.#kept.clients, next);
    return this.#calls.run(async () => {
      for (const change of changes) await this.#make(change);
      return this.#state();
    });
  }

  /** Ask the server for the change, unless an earlier call left the client so already. */
  async #make({ id, rights }: ClientChange): Promise<void> {
    const now = this.#kept.clients.find((client) => client.id === id)?.rights ?? null;
    if (now === rights) return;
    this.#kept = rights === null ? await this.#store.revoke(id) : await this.#store.change(id, rights);
  }

  #state(): McpState {
    const { clients, home } = this.#kept;
    return { url: `${home ?? this.#origin}/mcp`, clients: clients.map(shown) };
  }
}

/**
 * The clients to open Settings with; null, so no Connections part, when they cannot be read.
 *
 * @remarks
 * A failure is reported. A refusal is not: the page asks for everyone, also for one not in the workspace any more.
 */
export async function openConnections(keeper: ConnectionsKeeper, reporter: ErrorReporter): Promise<McpState | null> {
  try {
    return await keeper.read();
  } catch (error: unknown) {
    if (!(error instanceof NoAccessError)) reporter.report(error, { action: 'read the connected clients' });
    return null;
  }
}

/**
 * A draw that waits for `opened`, each state drawn in the order it came.
 *
 * @remarks
 * `opened` never rejects (a failure is already reported).
 */
export function drawnAfter<A extends unknown[]>(
  opened: Promise<unknown>,
  draw: (...state: A) => void,
): (...state: A) => void {
  return (...state) => {
    void opened.then(() => {
      draw(...state);
    });
  };
}
