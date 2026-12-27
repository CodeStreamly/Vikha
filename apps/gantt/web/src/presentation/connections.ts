// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * How agents reach the copy, as GanttApp's props: Settings → Connections, with the copy's MCP address, the clients
 * connected to it and their save, and the workspace's agent key on its owner's page (`agentKey.ts`).
 */
import type { GanttAppProps, McpState } from '../../../design-system/index.d.ts';
import { openConnections, type ConnectionsKeeper } from '../application/connections.ts';
import type { ErrorReporter } from '../application/ports.ts';
import { openAgentKey, type KeyDeps } from './agentKey.ts';

/** Settings → Connections of an open page: when the clients are first in, its props at each draw, reading them again. */
interface ClientsHere {
  readonly opened: Promise<void>;
  readonly props: () => Pick<GanttAppProps, 'mcp' | 'onMcpSave'>;
  /** Read the clients again and draw them at once; rejects when the server refuses or cannot be reached. */
  readonly again: () => Promise<void>;
}

/**
 * Settings → Connections for this page: the clients as last read or changed, the page drawn again with each.
 *
 * @remarks
 * There are no props until the clients are in, and none at all when the server did not give them, so Settings shows no
 * Connections part rather than an empty one. Clients not given are never asked for again: the person is not in the
 * workspace, and the page loads again when that changes. A change is drawn as the server answered it, for GanttApp shows only the
 * state it asked for, without a client let in meanwhile.
 *
 * @knownIssue design - GanttApp draws no Connections for one whose role is client, so the client they let in before
 * they had that role is given less and ended by who edits the settings alone (#269)
 */
export function openClients(keeper: ConnectionsKeeper, reporter: ErrorReporter, redraw: () => void): ClientsHere {
  let mcp: McpState | null = null;
  const show = (state: McpState): void => {
    mcp = state;
    redraw();
  };
  const onMcpSave = async (next: McpState): Promise<McpState> => {
    const saved = await keeper.save(next);
    show(saved);
    return saved;
  };
  const open = async (): Promise<void> => {
    const read = await openConnections(keeper, reporter);
    if (read !== null) show(read);
  };
  const opened = open();
  const again = async (): Promise<void> => {
    await opened;
    if (mcp !== null) show(await keeper.read());
  };
  return { opened, props: () => (mcp === null ? {} : { mcp, onMcpSave }), again };
}

/** The clients and the agent key together: their props at each draw, and reading both again. */
interface ConnectionsHere {
  readonly props: () => Pick<GanttAppProps, 'mcp' | 'onMcpSave' | 'agentKey'>;
  readonly again: () => Promise<void>;
}

/** What agents reach the copy with, for this page: the clients, and the agent key of the workspace its owner has open. */
export function openConnectionsPart(keeper: ConnectionsKeeper, key: KeyDeps): ConnectionsHere {
  const [clients, agentKey] = [openClients(keeper, key.reporter, key.redraw), openAgentKey(key)];
  return {
    props: () => ({ ...clients.props(), ...agentKey.props() }),
    again: async () => {
      await Promise.all([clients.again(), agentKey.again()]);
    },
  };
}
