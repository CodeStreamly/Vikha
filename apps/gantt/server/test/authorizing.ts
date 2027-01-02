// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Calling the copy's authorization server as an MCP client and a person's browser do: register, open the consent
 * window, answer it, exchange the code, refresh, and call `/mcp` with the token, over the app without a socket.
 *
 * @remarks
 * The app runs over the fixtures with the access use cases over a store in memory, counting secrets (the first client
 * is `client-1`, the first code `secret-1`, its tokens `secret-2` and `secret-3`) and a stopped clock. The copy is
 * reached as `http://127.0.0.1`, so its MCP entry is `http://127.0.0.1/mcp`. The page's folder holds a consent page.
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { makeApp } from '../src/interface/http.ts';
import { makeAccess } from './access.ts';
import type { Fetch } from './agent.ts';
import { CALLBACK, VERIFIER } from './factories.ts';
import type { MemoryAccess } from './memoryAccess.ts';
import { folder, KeptReports, services } from './serving.ts';

/** The copy's MCP entry as these tests reach it. */
const LOCAL_RESOURCE = 'http://127.0.0.1/mcp';

/** The consent page the page's folder holds in these tests. */
export const CONSENT_HTML = '<main id="consent"></main>';

/** The app over the fixtures and this store, answering these hosts besides this machine, with its access parts. */
export async function authorizingApp(
  over: { readonly hosts?: readonly string[]; readonly store?: MemoryAccess } = {},
): Promise<{ readonly fetch: Fetch } & ReturnType<typeof makeAccess>> {
  const root = folder();
  writeFileSync(join(root, 'consent.html'), CONSENT_HTML);
  const made = makeAccess(over.store);
  const served = {
    ...(await services(root, new KeptReports())),
    ...{ access: made.access, tokens: made.tokens, connections: made.connections },
  };
  const routes = makeApp(served, { static: root, hosts: new Set(over.hosts) });
  return { ...made, fetch: async (request) => routes.fetch(request) };
}

/** A request to the copy at this path, as 127.0.0.1, with these headers and this body. */
export function toCopy(
  path: string,
  init: { method?: string; body?: string | Uint8Array<ArrayBuffer>; headers?: Record<string, string> } = {},
): Request {
  return new Request(`http://127.0.0.1${path}`, { ...init, headers: { Host: '127.0.0.1', ...init.headers } });
}

/** A JSON post to the copy. */
export function posted(path: string, value: unknown): Request {
  const body = JSON.stringify(value);
  return toCopy(path, {
    method: 'POST',
    body,
    headers: { 'Content-Type': 'application/json', 'Content-Length': String(body.length) },
  });
}

/** A form post to the token endpoint. */
export function tokenRequest(fields: Readonly<Record<string, string>>): Request {
  const body = new URLSearchParams(fields).toString();
  return toCopy('/mcp/token', {
    method: 'POST',
    body,
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  });
}

/** The query of the first client's authorization request with an S256 challenge for the factories' verifier. */
export function authorizeQuery(over: Readonly<Record<string, string>> = {}): string {
  return new URLSearchParams({
    response_type: 'code',
    client_id: 'client-1',
    redirect_uri: CALLBACK,
    code_challenge: 'c'.repeat(43),
    code_challenge_method: 'S256',
    state: 'state-1',
    resource: LOCAL_RESOURCE,
    ...over,
  }).toString();
}

/** The exchange of the first code with the factories' verifier. */
export function exchangeFields(over: Readonly<Record<string, string>> = {}): Record<string, string> {
  return {
    grant_type: 'authorization_code',
    client_id: 'client-1',
    code: 'secret-1',
    redirect_uri: CALLBACK,
    code_verifier: VERIFIER,
    resource: LOCAL_RESOURCE,
    ...over,
  };
}

/** Register the Acme Agent, then let the person allow it these rights: the code is `secret-1`. */
export async function allowedOver(fetch: Fetch, rights: 'read' | 'propose'): Promise<Response> {
  await fetch(posted('/mcp/register', { client_name: 'Acme Agent', redirect_uris: [CALLBACK] }));
  return fetch(posted('/mcp/consent', { request: authorizeQuery(), answer: 'allow', rights }));
}

/** A `tools/list` call to `/mcp` with this access token. */
export function toolsWith(token: string): Request {
  return mcpWith(token, 'tools/list', {});
}

/** A `tools/call` of this tool with these arguments to `/mcp`, with this access token. */
export function callWith(token: string, name: string, args: Readonly<Record<string, unknown>> = {}): Request {
  return mcpWith(token, 'tools/call', { name, arguments: args });
}

/** A JSON-RPC call of this method with these parameters to `/mcp`, with this access token. */
function mcpWith(token: string, method: string, params: Readonly<Record<string, unknown>>): Request {
  const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method, params });
  return toCopy('/mcp', {
    method: 'POST',
    body,
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      'MCP-Protocol-Version': '2025-06-18',
      Authorization: `Bearer ${token}`,
    },
  });
}

/** The status and the JSON-RPC message of an MCP answer, sent as JSON or as its one event. */
export async function readCall(answer: Response): Promise<[number, unknown]> {
  const body = await answer.text();
  const sent = body.startsWith('{') ? body : (/^data: (.+)$/mu.exec(body)?.[1] ?? '');
  return [answer.status, JSON.parse(sent)];
}

/** A JSON-RPC answer to a tool's call, as far as these tests read it. */
const CALL_ANSWER = z.object({ result: z.object({ isError: z.boolean().optional() }) });

/** Whether a tool's call was answered as an error: true, or undefined when it ran. */
export function isErrorOf(answer: unknown): boolean | undefined {
  return CALL_ANSWER.parse(answer).result.isError;
}

/** The status and the JSON body of an answer. */
export async function read(answer: Response): Promise<[number, unknown]> {
  return [answer.status, await answer.json()];
}

/** An answer whole: its status, its headers but the id each request gets, and its body. */
export type WholeAnswer = readonly [status: number, headers: Readonly<Record<string, string>>, body: unknown];

/** The answer whole, to compare with another. */
export async function wholeOf(answer: Response): Promise<WholeAnswer> {
  const headers = [...answer.headers].filter(([name]) => name !== 'x-request-id');
  return [answer.status, Object.fromEntries(headers), await answer.json()];
}

/** Each answer without its headers: its status and its body. */
export function withoutHeaders(answers: readonly WholeAnswer[]): unknown[] {
  return answers.map(([status, , body]) => [status, body]);
}

/** The answer the MCP entry at this address gives a client that calls this method with its token or key. */
export async function askedAt(
  app: { fetch(request: Request): Response | Promise<Response> },
  { origin, token }: { readonly origin: string; readonly token: string },
  call: { readonly method: string; readonly params: Readonly<Record<string, unknown>> },
): Promise<Response> {
  const body = JSON.stringify({ jsonrpc: '2.0', id: 1, ...call });
  const headers = {
    ...{ Host: new URL(origin).host, Authorization: `Bearer ${token}`, 'Content-Length': String(body.length) },
    ...{ 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
  };
  return app.fetch(new Request(`${origin}/mcp`, { method: 'POST', body, headers }));
}
