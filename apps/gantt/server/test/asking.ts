// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * An MCP client of the copy, the SDK's own, speaking MCP 2026-07-28 over the app without a socket: it declares how it
 * asks its person (or not at all), answers every question one way, and keeps the questions it was asked.
 *
 * @remarks
 * It calls with the workspace's key (`k3y`), so it is its owner; the copy is reached as `http://127.0.0.1`.
 */
import {
  Client,
  StreamableHTTPClientTransport,
  type ClientCapabilities,
  type ElicitRequest,
  type ElicitResult,
} from '@modelcontextprotocol/client';
import { EventsClientExtension } from '@modelcontextprotocol/client/ext/events';
import { z } from 'zod';
import { CALLED, KEY, type Fetch } from './agent.ts';

/** How the client says it asks its person: the elicitation modes it declares, or null for no elicitation at all. */
export type Modes = NonNullable<ClientCapabilities['elicitation']> | null;

/** A client that asks its person this way and hears this answer, and the questions it was asked. */
export interface AskingClient {
  readonly client: Client;
  readonly asked: ElicitRequest['params'][];
}

/** A client of the app at `/mcp` declaring these modes, its person giving this answer to every question. */
export async function askingClient(fetch: Fetch, modes: Modes, answer: ElicitResult): Promise<AskingClient> {
  const capabilities: ClientCapabilities = modes === null ? {} : { elicitation: modes };
  const client = new Client(
    { name: 'Lumen Works agent', version: '1.0.0' },
    { capabilities, versionNegotiation: { mode: { pin: '2026-07-28' } } },
  );
  const asked: ElicitRequest['params'][] = [];
  if (modes !== null) {
    client.setRequestHandler('elicitation/create', (request) => {
      asked.push(request.params);
      return answer;
    });
  }
  await client.connect(bearerTransport(fetch, KEY));
  return { client, asked };
}

/** The way to the app at `/mcp` as `http://127.0.0.1`, every request holding this bearer token. */
function bearerTransport(fetch: Fetch, token: string): StreamableHTTPClientTransport {
  return new StreamableHTTPClientTransport(new URL('http://127.0.0.1/mcp'), {
    fetch: (url, init) => {
      const headers = new Headers(init?.headers);
      headers.set('Host', '127.0.0.1');
      headers.set('Authorization', `Bearer ${token}`);
      return fetch(new Request(url, { ...init, headers }));
    },
  });
}

/** The events side of a client at `/mcp` on MCP 2026-07-28, holding this token (the workspace's key unless given). */
export async function eventsClient(fetch: Fetch, token = KEY): Promise<EventsClientExtension> {
  const events = new EventsClientExtension();
  const client = new Client(
    { name: 'Lumen Works agent', version: '1.0.0' },
    { versionNegotiation: { mode: { pin: '2026-07-28' } }, extensions: [events] },
  );
  await client.connect(bearerTransport(fetch, token));
  return events;
}

/** A tool's answer as the client read it: its text, and whether it is an error. */
const READ = CALLED.extend({ isError: z.boolean().optional() });

/** Call the tool with these arguments: its text without the workspace it is of, and whether the answer is an error. */
export async function called(asking: AskingClient, name: string, args: object = {}): Promise<[string, boolean]> {
  const read = READ.parse(await asking.client.callTool({ name, arguments: { ...args } }));
  return [read.content[0]?.text ?? '', read.isError === true];
}
