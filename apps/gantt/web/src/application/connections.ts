// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Settings → Connections: the AI clients connected to the copy, their rights, and disconnecting one.
 *
 * @remarks
 * GanttApp shows the copy's MCP address and the clients (`mcp`), and reports the whole next state when a person
 * changes a client's rights or disconnects one (`onMcpSave`); the keeper turns that state into the server's calls,
 * one after another, against the clients it last read. GanttApp reads `mcp` once, when it mounts, so the page is drawn
 * only once the clients are in ({@link drawnAfter}).
 */
import type { McpClient, McpState } from '../../../design-system/index.d.ts';
import { orReported } from './fallback.ts';
import type { Connection, ConnectionsStore, ErrorReporter } from './ports.ts';
import { Serial } from '@vikha/domain';

/**
 * The kind of client a name says: ChatGPT, Claude, or else an agent working in code.
 *
 * @remarks
 * The name is the client's own word from its registration, never checked, so the kind only picks the label beside it;
 * the name itself is always shown as the client's account.
 *
 * @knownIssue design - McpClient has no kind for a client that is none of Claude, ChatGPT and Claude Code, so any
 * other client is shown as an agent in code; the design's answer (`client: 'other'` with its `name`) is built by #269
 * (#269)
 */
export function clientKind(name: string): McpClient['client'] {
  if (/chatgpt|openai/iu.test(name)) return 'chatgpt';
  return /claude/iu.test(name) && !/\bcode\b/iu.test(name) ? 'claude' : 'code';
}

/** A connected client as GanttApp shows it. */
function shown(connection: Connection): McpClient {
  return {
    id: connection.id,
    client: clientKind(connection.name),
    account: connection.name,
    at: connection.connectedAt,
    last: connection.lastUsedAt,
    rights: connection.rights,
  };
}

/** The clients the server keeps, read and changed one call after another, the last list it answered remembered. */
export class ConnectionsKeeper {
  readonly #store: ConnectionsStore;
  readonly #url: string;
  #kept: readonly Connection[] = [];
  readonly #saving = new Serial();

  /** A keeper over the store, for the copy whose MCP address is `url`. */
  constructor(store: ConnectionsStore, url: string) {
    this.#store = store;
    this.#url = url;
  }

  /** The address and the connected clients; rejects when the server cannot be reached. */
  async read(): Promise<McpState> {
    this.#kept = await this.#store.list();
    return this.#state();
  }

  /**
   * Make the server's clients what `next` shows, once the saves before it are done: a client whose rights differ is
   * given them, a client missing from it is disconnected.
   *
   * @remarks
   * Resolves to the clients as the server kept them; rejects with the server's refusal, the clients kept until then
   * remembered.
   */
  save(next: McpState): Promise<McpState> {
    return this.#saving.run(() => this.#apply(next));
  }

  async #apply(next: McpState): Promise<McpState> {
    for (const before of this.#kept) {
      const after = next.clients.find((c) => c.id === before.id);
      if (after === undefined) this.#kept = await this.#store.revoke(before.id);
      else if (after.rights !== before.rights) this.#kept = await this.#store.change(before.id, after.rights);
    }
    return this.#state();
  }

  #state(): McpState {
    return { url: this.#url, clients: this.#kept.map(shown) };
  }
}

/** The clients to open Settings with, or null once a failure to read them is reported: no Connections part then. */
export function openConnections(keeper: ConnectionsKeeper, reporter: ErrorReporter): Promise<McpState | null> {
  return orReported(() => keeper.read(), reporter, { action: 'read the connected clients' });
}

/**
 * A draw that waits for `opened`, each state drawn in the order it came.
 *
 * @remarks
 * `opened` never rejects (a failure is already reported, as {@link openConnections} does).
 *
 * @knownIssue design - GanttApp reads `mcp` only when it mounts, so the first draw waits for the clients and a client
 * connected while the page is open shows after a reload; GanttApp now follows a later `mcp`, which is taken up next (#269)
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
