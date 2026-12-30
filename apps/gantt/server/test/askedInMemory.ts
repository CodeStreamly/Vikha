// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A request to a real HTTP server over a connection in memory: Node's server takes any stream for one
 * ([`connection`](https://nodejs.org/api/http.html#event-connection)), so no port is opened.
 */
import { request, type Server } from 'node:http';
import { duplexPair } from 'node:stream';
import { text } from 'node:stream/consumers';

/** What was asked: its answer's status and text, and the client's leaving before it, which rejects the answer. */
interface Asked {
  readonly answer: Promise<[number | undefined, string]>;
  readonly leave: () => void;
}

/** Ask the server this, `METHOD /path`, with this body when there is one. */
export function askInMemory(server: Server, asking: string, body = ''): Asked {
  const [client, side] = duplexPair();
  server.emit('connection', side);
  const [method = '', path = ''] = asking.split(' ');
  const { promise: answer, resolve, reject } = Promise.withResolvers<[number | undefined, string]>();
  const headers = { Host: '127.0.0.1' };
  const asked = request({ createConnection: () => client, method, path, headers }, (reply) => {
    text(reply).then((said) => {
      resolve([reply.statusCode, said]);
    }, reject);
  });
  asked.once('error', reject).end(body);
  return { answer, leave: () => asked.destroy(new Error('the tab was closed')) };
}
