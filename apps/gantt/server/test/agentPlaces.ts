// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * An agent let into Acme and Quillbrook with one credential, called as an MCP client calls it, without the route.
 *
 * @remarks
 * Each workspace has services and payments of its own. In Acme the agent acts for Dana and may propose changes, in
 * Quillbrook for Omar and may only read.
 */
import { createMcpHandler } from '@modelcontextprotocol/server';
import { ROLE_TEMPLATES } from '@vikha/domain';
import { z } from 'zod';
import { agentServer } from '../src/interface/agentTools.ts';
import type { AgentPlace, AgentPlaces } from '../src/interface/agentPlaces.ts';
import { CALLED, makeCaller, result, tool, type Fetch } from './agent.ts';
import { openKeptCopy } from './copying.ts';
import { makeGrantPerson } from './factories.ts';
import { folder, KeptReports, services } from './serving.ts';

/** A workspace of this name, served apart from any other, where the agent acts for this person with these rights. */
async function makePlace(
  held: { readonly id: string; readonly name: string; readonly address: string },
  rights: { readonly person: string; readonly mayPropose: boolean },
): Promise<AgentPlace> {
  const { copy } = await openKeptCopy(held);
  const caller = makeCaller({
    ...{ isOwner: false, mayPropose: rights.mayPropose, access: ROLE_TEMPLATES.owner },
    person: makeGrantPerson({ name: rights.person }),
  });
  return {
    services: { ...(await services(folder(), new KeptReports())), workspace: copy },
    caller,
    noteUse: () => Promise.resolve(),
  };
}

/** Acme, where the agent may propose changes for Dana, and Quillbrook, where it may only read, for Omar. */
export async function makePlaces(): Promise<readonly [AgentPlace, AgentPlace]> {
  return [
    await makePlace({ id: 'workspace-1', name: 'Acme', address: 'acme' }, { person: 'Dana', mayPropose: true }),
    await makePlace(
      { id: 'quill-1', name: 'Quillbrook', address: 'quillbrook' },
      { person: 'Omar', mayPropose: false },
    ),
  ];
}

/** The agent's entry over these workspaces. */
function entryOf(places: AgentPlaces): Fetch {
  const handler = createMcpHandler(() => agentServer(places));
  return (request) => handler.fetch(request);
}

/** A tool's answer as it was given: whether it is an error, and each piece of its text. */
interface PlacedAnswer {
  readonly isError: boolean;
  readonly texts: readonly string[];
}

/** What the tool answers an agent in these workspaces. */
export async function answerIn(places: AgentPlaces, name: string, args: object = {}): Promise<PlacedAnswer> {
  const sent = await result(entryOf(places), 'tools/call', { name, arguments: args });
  const { content, isError } = CALLED.extend({ isError: z.boolean().optional() }).parse(sent);
  return { isError: isError === true, texts: content.map((part) => part.text) };
}

/** The payments of a workspace with the money received on each. */
const PAYMENTS = z.object({ payments: z.array(z.object({ received: z.array(z.unknown()) })) });

/** How many receipts each workspace holds, as an agent in that one alone reads its payments. */
export async function receiptsIn(places: AgentPlaces): Promise<number[]> {
  const read = await Promise.all(places.map((place) => tool(entryOf([place]), 'read_payments')));
  return read.map((text) => PAYMENTS.parse(JSON.parse(text)).payments.flatMap(({ received }) => received).length);
}

/** A tool as the agent finds it, with what it says of itself and the names of what it takes. */
const LISTED = z.object({
  tools: z.array(
    z.object({
      name: z.string(),
      description: z.string(),
      inputSchema: z.object({ properties: z.record(z.string(), z.unknown()).optional() }),
    }),
  ),
});

/** A tool as {@link listedIn} tells it. */
interface ListedTool {
  readonly name: string;
  readonly description: string;
  readonly takesWorkspace: boolean;
}

/** Every tool an agent in these workspaces finds, and whether it takes the workspace a call is meant for. */
export async function listedIn(places: AgentPlaces): Promise<ListedTool[]> {
  const { tools } = LISTED.parse(await result(entryOf(places), 'tools/list'));
  return tools.map(({ name, description, inputSchema }) => ({
    name,
    description,
    takesWorkspace: 'workspace' in (inputSchema.properties ?? {}),
  }));
}
