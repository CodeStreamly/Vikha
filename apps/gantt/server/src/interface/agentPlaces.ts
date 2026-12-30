// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspaces an agent works in: which of them a call means, and which one its answer is of.
 *
 * @remarks
 * A person may let one client into several workspaces, so every tool takes `workspace`, an address. A client in one may
 * leave it out; from a client in several a call that names none, or one the client is not in, does nothing and is told
 * where the client works. An answer ends with the name and address of its workspace as a piece of its own, so what an
 * agent reads or records is never taken for another company's.
 *
 * @security every call of a tool - it runs in a workspace its credential opens, as its person may there, or in none
 */
import type { InputRequiredResult, McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { refusal, type Answer, type Caller } from './agentAnswers.ts';
import type { Services } from './services.ts';
import { holdsUnkept, UNKEPT } from './keptText.ts';

/** A workspace an agent works in, and who calls there. */
export interface AgentPlace {
  readonly services: Services;
  readonly caller: Caller;
  /** Note that the agent's client called here now, which the workspace's Settings show; nothing for its key. */
  readonly noteUse: () => Promise<void>;
}

/** Every workspace an agent works in: one at least. */
export type AgentPlaces = readonly [AgentPlace, ...AgentPlace[]];

/** Puts one tool on a server, over the workspaces the agent works in. */
export type Registering = (server: McpServer, places: AgentPlaces) => void;

/** What every tool takes beside its own: the workspace the call is meant for. */
export const MEANT = z.object({
  workspace: z
    .string()
    .min(1)
    .max(200)
    .optional()
    .describe('The address of the workspace meant, from read_workspaces; left out only by a client that works in one'),
});

/** The services of a workspace, whatever comes with them. */
type Placed = Pick<AgentPlace, 'services'>;

/** The name and the address of the workspace; null when the copy holds none any more. */
function namedIn({ services }: Placed): { readonly name: string; readonly address: string } | null {
  const held = services.workspace.held();
  return held === null ? null : { name: held.name, address: held.address };
}

/** The workspace a call means: the one at this address, or, when it names none, the only one there is; else null. */
export function meantBy<P extends Placed>(places: readonly P[], address: string | undefined): P | null {
  const isMeant = (place: P): boolean =>
    address === undefined ? places.length === 1 : namedIn(place)?.address === address.toLowerCase();
  return places.find(isMeant) ?? null;
}

/** Where the client works, by address and name. */
export function worksIn(places: readonly Placed[]): string {
  const named = places.flatMap((place) => namedIn(place) ?? []);
  return `It works in ${named.map((one) => `${one.address} ("${one.name}")`).join(', ')}.`;
}

/** Why a call that means none of these workspaces did nothing, and which ones it may name. */
export function whyNowhere(places: readonly Placed[], address: string | undefined): string {
  const works = `Nothing was done. ${worksIn(places)}`;
  return address === undefined
    ? `This client works in several workspaces: name one in "workspace" by its address. ${works}`
    : `This client does not work in the workspace "${address}". ${works} A person adds a workspace in Settings → Connections.`;
}

/** Whether the tool answered, rather than asked a person first, which holds no content. */
function isAnswered(given: Answer | InputRequiredResult): given is Answer {
  return 'content' in given;
}

/** The answer with the workspace it is of at its end; a question to a person, and an answer of no workspace, as it is. */
function signed(place: AgentPlace, answer: Answer | InputRequiredResult): Answer | InputRequiredResult {
  const workspace = namedIn(place);
  if (workspace === null || !isAnswered(answer)) return answer;
  return { ...answer, content: [...answer.content, { type: 'text', text: JSON.stringify({ workspace }) }] };
}

/**
 * Run the tool in the workspace the call means and say which one it was; in none, when it means none of these or says a
 * character the database keeps nowhere.
 *
 * @remarks
 * A client in several workspaces is noted as used in the one it called; one in a single workspace is by whatever it
 * asks of the entry (`mcp.ts`).
 */
export async function inPlace(
  places: AgentPlaces,
  sent: unknown,
  work: (place: AgentPlace) => Promise<Answer | InputRequiredResult>,
): Promise<Answer | InputRequiredResult> {
  if (holdsUnkept(JSON.stringify(sent))) return refusal(UNKEPT);
  const { workspace } = MEANT.parse(sent);
  const place = meantBy(places, workspace);
  if (place === null) return refusal(whyNowhere(places, workspace));
  if (places.length > 1) await place.noteUse();
  return signed(place, await work(place));
}

/** What an agent may do in each of its workspaces, and for whom: a person's name, null for the workspace's owner. */
export function placesTold(places: AgentPlaces): unknown {
  return {
    workspaces: places.flatMap((place) => {
      const { caller } = place;
      const named = namedIn(place);
      return named === null
        ? []
        : [{ ...named, rights: caller.mayPropose ? 'propose' : 'read', person: caller.person?.name ?? null }];
    }),
  };
}
