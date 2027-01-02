// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Calling the agent's entry at `/mcp` as an MCP client does, over the app and the fixtures, without a socket.
 *
 * @remarks
 * The key `k3y` is the one the copy keeps (as its SHA-256 only) unless a test gives another.
 */
import { z } from 'zod';
import type { Caller } from '../src/interface/agentAnswers.ts';
import { keyDigest } from '../src/interface/agentKey.ts';
import { makeApp } from '../src/interface/http.ts';
import type { Services } from '../src/interface/services.ts';
import { MemoryAgentKeys } from './agentKeys.ts';
import { folder, KeptReports, services } from './serving.ts';
import type { MemoryPayments } from './support.ts';
import { BY_ITSELF } from '../src/application/author.ts';

/** The key the copy keeps in these tests. */
export const KEY = 'k3y';

/** Who calls a server of tools made without the route: the holder of the key of the copy's first workspace, its owner. */
export function makeCaller(over: Partial<Caller> = {}): Caller {
  const [entry, ownsCopy] = [new URL('http://127.0.0.1/mcp'), () => Promise.resolve(true)];
  const caller: Caller = {
    mayPropose: true,
    isOwner: true,
    canReachCopy: true,
    ...{ ownsCopy, ownsAll: ownsCopy, through: { grant: null, key: keyDigest(KEY) } },
    entry,
    ...BY_ITSELF,
    person: null,
    again: () => Promise.resolve(caller),
    ...over,
  };
  return caller;
}

/** A JSON-RPC answer with a result. */
const RESULT = z.object({ result: z.record(z.string(), z.unknown()) });

/** A tool as `tools/list` names it. */
export const TOOLS = z.object({
  tools: z.array(
    z.object({
      name: z.string(),
      title: z.string(),
      annotations: z.object({
        readOnlyHint: z.boolean(),
        destructiveHint: z.boolean(),
        idempotentHint: z.boolean(),
        openWorldHint: z.boolean(),
      }),
    }),
  ),
});

/** A tool's answer: its text. */
export const CALLED = z.object({ content: z.array(z.object({ type: z.literal('text'), text: z.string() })) });

/** What answers a web Request, as the server hands each one to the routes. */
export type Fetch = (request: Request) => Promise<Response>;

/** The app over the fixtures, the copy keeping this digest as its agent key (`k3y`'s unless given), with these services swapped in and these payments kept. */
export async function app(
  digest: string | null = keyDigest(KEY),
  swapped: Partial<Services> = {},
  payments?: MemoryPayments,
): Promise<Fetch> {
  const base = await services(folder(), new KeptReports(), payments);
  const served: Services = { ...base, agentKeys: new MemoryAgentKeys(digest), ...swapped };
  const routes = makeApp(served, { static: folder(), hosts: new Set() });
  return async (request) => routes.fetch(request);
}

/** One JSON-RPC call to `/mcp` with this key (none when null): the status and the body. */
export async function call(
  fetch: Fetch,
  key: string | null,
  method: string,
  params: object = {},
): Promise<[number, string]> {
  const auth = key === null ? {} : { Authorization: `Bearer ${key}` };
  const answer = await fetch(
    new Request('http://127.0.0.1/mcp', {
      method: 'POST',
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
      headers: {
        Host: '127.0.0.1',
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        'MCP-Protocol-Version': '2025-06-18',
        ...auth,
      },
    }),
  );
  return [answer.status, await answer.text()];
}

/** A `tools/list` call to `/mcp` with this Authorization header as it stands, and this body (the call's unless given). */
export function authorized(
  header: string,
  body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
): Request {
  return new Request('http://127.0.0.1/mcp', {
    method: 'POST',
    body,
    headers: {
      Host: '127.0.0.1',
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      Authorization: header,
    },
  });
}

/** The result of a call made with the workspace's key, from its JSON or its one event. */
export async function result(url: Fetch, method: string, params: object = {}): Promise<Record<string, unknown>> {
  const [, body] = await call(url, KEY, method, params);
  const sent = body.startsWith('{') ? body : (/^data: (.+)$/mu.exec(body)?.[1] ?? '');
  return RESULT.parse(JSON.parse(sent)).result;
}

/** What a tool answers, called with the workspace's key: its first piece, the one before the workspace it is of. */
export async function tool(url: Fetch, name: string, args: object = {}): Promise<string> {
  const called = CALLED.parse(await result(url, 'tools/call', { name, arguments: args }));
  return called.content[0]?.text ?? '';
}

/** Whom an agent saves for, and why. */
export const AGREED_BY_DEV = { by: 'dev-1', comment: 'agreed' };

/** What a tool that saves answers, called for the agreed person: the record kept, or why not. */
export function asked(url: Fetch, name: string, args: Readonly<Record<string, unknown>>): Promise<string> {
  return tool(url, name, name.startsWith('read_') ? args : { ...args, ...AGREED_BY_DEV });
}

/** A history in an answer, of each line what was done, by which agent, in words and why. */
export const TOLD_LOG = z.array(
  z.object({ action: z.string(), agent: z.string(), summary: z.string(), comment: z.string() }),
);

/** The record a tool that saves answers with, in this shape. */
export async function answeredIn<T>(shape: z.ZodType<T>, ...sent: Parameters<typeof asked>): Promise<T> {
  return shape.parse(JSON.parse(await asked(...sent)));
}

/** The app over the fixtures where a tool was called first, for the agreed person. */
export async function appAfter(...first: [name: string, args: Readonly<Record<string, unknown>>]): Promise<Fetch> {
  const url = await app();
  await asked(url, ...first);
  return url;
}
