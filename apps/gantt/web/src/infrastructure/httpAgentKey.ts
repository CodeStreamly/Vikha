// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A workspace's agent key at the local server (`/api/workspaces/<id>/agent-key`,
 * `apps/gantt/server/src/interface/agentKeys.ts`) as the page's AgentKeySource.
 */
import type { AgentKeyMade, AgentKeyRefusalKind, AgentKeySet, AgentKeyState } from '@vikha/domain';
import { AgentKeyRefusedError, type AgentKeySource } from '../application/agentKey.ts';
import { answered, bodyOf, fieldOf, oneOf, readRequest, textOf, type Fetch, type Reply } from './serverAnswer.ts';

/** The refusals the server names. */
const KINDS: readonly AgentKeyRefusalKind[] = ['notOwner', 'gone', 'changed'];

/** What each act is at the server. */
type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';

/** Who set the key and when; null when the answer does not say. */
function setOf(value: unknown): AgentKeySet | null {
  const [by, at] = [textOf(value, 'by'), textOf(value, 'at')];
  return by === null || at === null ? null : { by, at };
}

/** The refusal a body names; null when it names none. */
function refusalOf(body: unknown): AgentKeyRefusedError | null {
  const kind = oneOf(KINDS, fieldOf(body, 'kind'));
  return kind === null ? null : new AgentKeyRefusedError(kind, textOf(body, 'error') ?? kind);
}

/** Whether the mark is one of this state: a key kept has one, and no key has none. */
function isMarked({ state, mark }: Partial<AgentKeyState>): boolean {
  return state === 'kept' ? typeof mark === 'string' : state === 'none' && mark === null;
}

/** Whether the answer says how the key stands and where agents connect. */
function isState(answer: Partial<AgentKeyState>): answer is AgentKeyState {
  return isMarked(answer) && typeof answer.address === 'string';
}

/** Whether the answer holds a key too. */
function isMade(answer: Partial<AgentKeyMade>): answer is AgentKeyMade {
  return isState(answer) && typeof fieldOf(answer, 'key') === 'string';
}

/** The answer the reply holds, `set` read whole or not at all; rejects with the refusal it names, else as `answered` does. */
async function heldIn<A extends AgentKeyState>(
  reply: Reply,
  complete: (answer: Partial<A>) => answer is A,
): Promise<A> {
  const body = await bodyOf(reply);
  const refusal = refusalOf(body);
  if (refusal !== null) throw refusal;
  const answer = await answered<A & { error?: string }>(
    { ok: reply.ok, status: reply.status, json: () => Promise.resolve(body) },
    (said): said is A & { error?: string } => complete(said),
  );
  return { ...answer, set: setOf(answer.set) };
}

/** Where a workspace's key is at the server. */
function keyAt(workspace: string): string {
  return `/api/workspaces/${encodeURIComponent(workspace)}/agent-key`;
}

/**
 * GET reads how the key stands, POST issues the first, PUT replaces it, DELETE removes it; none sends a body, and each
 * of the last three names the key the person saw as `?seen=<mark>`, left out when they saw none.
 */
export function httpAgentKey(fetchFn: Fetch<Method>): AgentKeySource {
  const act = (method: Method, workspace: string, seen: string | null): Promise<Reply> => {
    const query = seen === null ? '' : `?seen=${encodeURIComponent(seen)}`;
    return fetchFn(`${keyAt(workspace)}${query}`, readRequest(method));
  };
  return {
    read: async (workspace) => heldIn<AgentKeyState>(await act('GET', workspace, null), isState),
    issue: async (workspace, seen) => heldIn<AgentKeyMade>(await act('POST', workspace, seen), isMade),
    replace: async (workspace, seen) => heldIn<AgentKeyMade>(await act('PUT', workspace, seen), isMade),
    remove: async (workspace, seen) => heldIn<AgentKeyState>(await act('DELETE', workspace, seen), isState),
  };
}
