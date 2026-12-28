// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * How agents reach the copy, as GanttApp's props: Settings → Connections, with the copy's MCP address, the clients
 * connected to it, their save and their workspaces, and the workspace's agent key on its owner's page (`agentKey.ts`).
 */
import type { GanttAppProps, McpState } from '../../../design-system/index.d.ts';
import { backOf, chosenIn, liveIn, type AwayChoice } from '../application/awayChoice.ts';
import { openConnections, PlacesChangedError, type ConnectionsKeeper } from '../application/connections.ts';
import { openAgentKey, type KeyDeps } from './agentKey.ts';
import type { SigningAway } from './signInAway.ts';

/** What GanttApp is given of the clients. */
type ClientProps = Pick<
  GanttAppProps,
  'mcp' | 'onMcpSave' | 'onMcpPlaces' | 'onMcpDisconnect' | 'onMcpSignIn' | 'mcpChosen'
>;

/** Where a failure to read the clients goes, the page drawn again, and signing in from it to one more workspace. */
interface ClientsDeps extends Pick<KeyDeps, 'reporter' | 'redraw'> {
  readonly signing: SigningAway;
}

/** Settings → Connections of an open page: when the clients are first in, its props at each draw, reading them again. */
interface ClientsHere {
  readonly opened: Promise<void>;
  readonly props: () => ClientProps;
  /** Read the clients again and draw them at once; rejects when the server refuses or cannot be reached. */
  readonly again: () => Promise<void>;
}

/**
 * The choice a sign-in brought back for one of these clients, and how it ended; none when the client is gone meanwhile, or
 * is another person's.
 */
function chosenAgain(left: AwayChoice | null, { clients }: McpState): Pick<ClientProps, 'mcpChosen'> {
  const places = clients.find(({ id }) => id === left?.client)?.places;
  if (!left?.client || !left.came || places === undefined) return {};
  const [workspaces, back] = [chosenIn(left.chosen), backOf(left, left.came, places)];
  return { mcpChosen: { client: left.client, workspaces, back } };
}

/** Leaving for a sign-in from a client's workspaces, what was chosen there kept; no prop where there is no way in. */
function signingIn(signing: SigningAway, shown: () => McpState): Pick<ClientProps, 'onMcpSignIn'> {
  const [way, { here, leave }] = [signing.way(), signing];
  if (way === null) return {};
  return {
    onMcpSignIn: async (asked, { client, workspaces }) => {
      const places = shown().clients.find(({ id }) => id === client)?.places ?? [];
      await Promise.resolve();
      leave(way, { ...here(), asked, client, live: liveIn(places), chosen: chosenIn(workspaces), came: null });
    },
  };
}

/**
 * Settings → Connections for this page: the clients as last read or changed, the page drawn again with each.
 *
 * @remarks
 * There are no props until the clients are in, and none at all when the server did not give them, so Settings shows no
 * Connections part rather than an empty one. Clients not given are never asked for again: the person is not in the
 * workspace, and the page loads again when that changes. A change is drawn as the server answered it, for GanttApp shows only the
 * state it asked for, without a client let in meanwhile. A move refused because the workspaces changed is drawn too, with
 * them as they are.
 *
 * @knownIssue design - GanttApp draws no Connections for one whose role is client, so the client they let in before
 * they had that role is given less and ended by who edits the settings alone (#269)
 */
export function openClients(keeper: ConnectionsKeeper, { reporter, redraw, signing }: ClientsDeps): ClientsHere {
  let [mcp, chosen]: [McpState | null, Pick<ClientProps, 'mcpChosen'>] = [null, {}];
  const show = (state: McpState): McpState => {
    mcp = state;
    redraw();
    return state;
  };
  const acts: Omit<ClientProps, 'mcp' | 'mcpChosen' | 'onMcpSignIn'> = {
    onMcpSave: async (next) => show(await keeper.save(next)),
    onMcpPlaces: async (client, { workspaces, was }) => {
      try {
        return show(await keeper.move(client, { workspaces: chosenIn(workspaces), was: chosenIn(was) }));
      } catch (error: unknown) {
        if (error instanceof PlacesChangedError) show(keeper.shown());
        throw error;
      }
    },
    onMcpDisconnect: async (client) => show(await keeper.end(client)),
  };
  const open = async (): Promise<void> => {
    const read = await openConnections(keeper, reporter);
    if (read === null) return;
    chosen = chosenAgain(signing.left, read);
    show(read);
  };
  const opened = open();
  const again = async (): Promise<void> => {
    await opened;
    if (mcp !== null) show(await keeper.read());
  };
  const props = (): ClientProps =>
    mcp === null ? {} : { mcp, ...chosen, ...acts, ...signingIn(signing, () => keeper.shown()) };
  return { opened, props, again };
}

/** The clients and the agent key together: their props at each draw, and reading both again. */
interface ConnectionsHere {
  readonly props: () => ClientProps & Pick<GanttAppProps, 'agentKey'>;
  readonly again: () => Promise<void>;
}

/** What agents reach the copy with, for this page: the clients, and the agent key of the workspace its owner has open. */
export function openConnectionsPart(keeper: ConnectionsKeeper, key: KeyDeps, signing: SigningAway): ConnectionsHere {
  const [clients, agentKey] = [openClients(keeper, { ...key, signing }), openAgentKey(key)];
  return {
    props: () => ({ ...clients.props(), ...agentKey.props() }),
    again: async () => {
      await Promise.all([clients.again(), agentKey.again()]);
    },
  };
}
