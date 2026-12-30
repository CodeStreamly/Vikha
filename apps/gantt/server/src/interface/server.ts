// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The HTTP server: Node's own, each request handed to the routes as a web Request, and errors outside any route
 * reported.
 *
 * @remarks
 * Node's `http` server and Hono's `fetch` meet here in a few lines instead of an adapter package, whose types pull
 * in the browser's WebSocket names the server has no use for.
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { Readable, type Duplex } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ErrorReporter } from '../application/ports.ts';
import { makeApp } from './http.ts';
import type { ServedWorkspaces, ServedSite } from './services.ts';

/** The answer to a request the server could not read. */
const BAD_REQUEST = '{"error":"Bad Request"}';

/** What answers a web Request. */
type Fetch = (request: Request) => Response | Promise<Response>;

/** The request's URL on the host it names; on localhost when its Host header names none. */
function urlOf(incoming: IncomingMessage): string {
  const path = incoming.url ?? '/';
  const named = `http://${incoming.headers.host ?? ''}${path}`;
  return URL.canParse(named) ? named : `http://localhost${path}`;
}

/** The request's headers, as sent. */
function headersOf(incoming: IncomingMessage): Headers {
  const headers = new Headers();
  const raw = incoming.rawHeaders;
  for (let i = 0; i + 1 < raw.length; i += 2) headers.append(raw[i] ?? '', raw[i + 1] ?? '');
  return headers;
}

/** The answer's headers for Node: each Set-Cookie kept as its own line, which a plain object would fold into one. */
function headersFor(headers: Headers): Record<string, string | string[]> {
  return { ...Object.fromEntries(headers), 'set-cookie': headers.getSetCookie() };
}

/** The request as a web Request with this signal: its URL, method, headers and, unless it is a GET or HEAD, its body. */
function webRequest(incoming: IncomingMessage, signal: AbortSignal): Request {
  const method = incoming.method ?? 'GET';
  const init = { method, headers: headersOf(incoming), signal };
  if (method === 'GET' || method === 'HEAD') return new Request(urlOf(incoming), init);
  return new Request(urlOf(incoming), { ...init, body: Readable.toWeb(incoming), duplex: 'half' });
}

/** Whether the answer broke off because its client closed the connection. */
function isClientGone(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ERR_STREAM_PREMATURE_CLOSE';
}

/**
 * Answer one request with the routes; whatever escapes them closes the connection and is reported.
 *
 * @remarks
 * The answer is written as it is made, so an event stream (MCP's) reaches the client before it ends.
 * A client that leaves before its answer ends (a closed tab, an agent's stream) is no failure of the server's; one that
 * left before the answer was ready has it let go unread, so no event stream goes on for nobody. The request's signal is
 * aborted once its answer is closed, whole or not, so what is being made for it can end too.
 */
export function listener(
  fetch: Fetch,
  reporter: ErrorReporter,
): (incoming: IncomingMessage, outgoing: ServerResponse) => void {
  return (incoming, outgoing) => {
    const closed = new AbortController();
    outgoing.once('close', () => {
      closed.abort();
    });
    const answer = async (): Promise<void> => {
      const response = await fetch(webRequest(incoming, closed.signal));
      outgoing.writeHead(response.status, headersFor(response.headers));
      const { body }: { readonly body: ReadableStream<Uint8Array> | null } = response;
      if (body === null) outgoing.end();
      else if (outgoing.destroyed) await body.cancel();
      else await pipeline(Readable.fromWeb(body), outgoing);
    };
    const client = incoming.socket.remoteAddress ?? '';
    answer().catch((error: unknown) => {
      outgoing.destroy();
      if (!isClientGone(error)) reporter.report(error, { source: 'server', client });
    });
  };
}

/**
 * What to do with an error outside any route (a request that cannot be read, a connection broken mid-answer).
 *
 * @remarks
 * It is reported; when the connection can still be written, it is answered 400 in JSON and closed.
 */
export function clientError(
  reporter: ErrorReporter,
): (error: Error, socket: Duplex & { remoteAddress?: string }) => void {
  return (error, socket) => {
    reporter.report(error, { source: 'server', client: socket.remoteAddress ?? '' });
    if (!socket.writable) return;
    const head = 'HTTP/1.1 400 Bad Request\r\nContent-Type: application/json; charset=utf-8\r\nCache-Control: no-store';
    socket.end(`${head}\r\nContent-Length: ${String(BAD_REQUEST.length)}\r\nConnection: close\r\n\r\n${BAD_REQUEST}`);
  };
}

/** A server answering with these routes, listening on the port (0: any free one) of every interface. */
export function listen(fetch: Fetch, reporter: ErrorReporter, port: number): Promise<Server> {
  const server = createServer(listener(fetch, reporter));
  server.on('clientError', clientError(reporter));
  return new Promise((resolve) => {
    server.listen(port, '0.0.0.0', () => {
      resolve(server);
    });
  });
}

/** The server over the copy's workspaces, listening on the port (0: any free one) of every interface. */
export function serve(served: ServedWorkspaces, site: ServedSite, port: number): Promise<Server> {
  const services = served.first();
  const app = makeApp(services, site, served);
  return listen((request) => app.fetch(request), services.reporter, port);
}
