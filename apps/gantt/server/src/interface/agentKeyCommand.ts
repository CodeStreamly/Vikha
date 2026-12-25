// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The command `agent-key [address]`: a new agent key for the workspace at this address, or for the copy's first when
 * none is named, said once; the workspace's last key stops working.
 *
 * @remarks
 * The address is its first part alone, `acme`, as the workspace keeps it (`domain/workspaceAddress.ts`).
 * Run on the copy's own machine, it is the way for an administrator with no page at hand; the owner of a workspace
 * issues its key in Settings (`interface/agentKeys.ts`). Its key is a line in the workspace's history too, by the
 * command, and open pages hear of it.
 */
import { AgentKeyRefusedError } from '../application/agentKey.ts';
import { NO_WORKSPACE } from '../domain/recording.ts';
import type { Services, ServedWorkspaces } from './services.ts';

/** The command's name, which is also who set a key it issued. */
const COMMAND = 'agent-key';

/** How a workspace is named to the command. */
const NAMED = "by the first part of its address, acme for acme.<the copy's address>";

/** What a run finds: the workspace the key is for, or why there is none. */
type Found = { readonly services: Services } | { readonly why: string };

/** The workspace at the address. */
async function namedAt(served: ServedWorkspaces, address: string): Promise<Found> {
  const at = await served.at(address);
  const services = at === null ? null : await served.of(at.id);
  return services === null ? { why: `No workspace of this copy is at ${address}: name it ${NAMED}` } : { services };
}

/** The copy's first workspace; one deleted beside others is not replaced by a guess. */
async function firstOf(served: ServedWorkspaces): Promise<Found> {
  const services = served.first();
  if (!services.workspace.isEmpty()) return { services };
  if ((await served.registry()).workspace.isEmpty()) return { why: NO_WORKSPACE };
  return { why: `The copy's first workspace was deleted: name another, agent-key <address>, ${NAMED}` };
}

/** The key made in this workspace, or why none was. */
async function issuedIn({ agentKey }: Services, say: (line: string) => void): Promise<number> {
  try {
    say(`Agent key: ${await agentKey.anew(COMMAND)}`);
    say('Shown once: connect an agent to /mcp with the header Authorization: Bearer <key>.');
    return 0;
  } catch (error: unknown) {
    if (!(error instanceof AgentKeyRefusedError)) throw error;
    say(error.message);
    return 1;
  }
}

/** `agent-key [address]`: the key said, 0; no such workspace, or none at all, said, 1; wrong arguments, 2. */
export async function agentKeyCommand(
  args: readonly string[],
  served: ServedWorkspaces,
  say: (line: string) => void,
): Promise<number> {
  const [address, ...rest] = args;
  if (rest.length > 0) {
    say("usage: node src/main.ts agent-key [the first part of a workspace's address]");
    return 2;
  }
  const found = address === undefined ? await firstOf(served) : await namedAt(served, address);
  if ('services' in found) return issuedIn(found.services, say);
  say(found.why);
  return 1;
}
