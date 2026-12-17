// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * An error nobody caught still reaches the reporter: outside any route, in the server, and in the process.
 */
import assert from 'node:assert/strict';
import { IncomingMessage, ServerResponse } from 'node:http';
import { Socket } from 'node:net';
import { PassThrough } from 'node:stream';
import { test } from 'vitest';
import { installHooks } from '../../src/commands.ts';
import type { ErrorReporter } from '../../src/application/ports.ts';
import { clientError, listener } from '../../src/interface/server.ts';
import { ask, FakeProcess, KeptReports, server } from '../serving.ts';

test('an exception nobody caught is reported, then printed, and the process ends with 1', () => {
  const [reporter, events] = [new KeptReports(), new FakeProcess()];
  installHooks(reporter, events);
  const error = new Error('nobody caught this');
  events.emit('uncaughtException', error);
  assert.deepEqual(reporter.reports, [[error, { source: 'main' }]]);
  assert.match(events.written.join(''), /Error: nobody caught this/u);
  assert.deepEqual(events.codes, [1]);
});

test('an exception with no stack is printed as its name and message', () => {
  const [reporter, events] = [new KeptReports(), new FakeProcess()];
  installHooks(reporter, events);
  events.emit('uncaughtException', Object.assign(new Error('no trace'), { stack: undefined }));
  assert.deepEqual([events.written, events.codes], [['Error: no trace\n'], [1]]);
});

test('a promise rejected with no handler is reported as one', () => {
  const [reporter, events] = [new KeptReports(), new FakeProcess()];
  installHooks(reporter, events);
  events.emit('unhandledRejection', 'a reason');
  assert.deepEqual(reporter.reports, [['a reason', { source: 'promise' }]]);
  assert.deepEqual([events.written, events.codes], [['a reason\n'], [1]]);
});

test('an error outside any route is reported by the server and answered 400 while it can be', () => {
  const reporter = new KeptReports();
  const socket = Object.assign(new PassThrough(), { remoteAddress: '127.0.0.1' });
  const said: string[] = [];
  socket.on('data', (chunk: Buffer) => said.push(chunk.toString()));
  const error = new Error('nobody caught this');
  clientError(reporter)(error, socket);
  const closed = new PassThrough();
  closed.destroy();
  clientError(reporter)(error, closed);
  assert.deepEqual(reporter.reports, [
    [error, { source: 'server', client: '127.0.0.1' }],
    [error, { source: 'server', client: '' }],
  ]);
  assert.match(said.join(''), /^HTTP\/1\.1 400 Bad Request\r\n[^]*\{"error":"Bad Request"\}$/u);
});

test('a request the server cannot read is answered 400 in JSON', async () => {
  const answer = await server((url) =>
    ask(`${url}/api/settings`, { method: 'PUT', body: '{}', headers: { 'Content-Length': 'x1' } }),
  );
  assert.equal(answer.status, 400);
});

test('a request naming no method, path or host is read as a GET of / on localhost, its failure reported', async () => {
  const incoming = Object.assign(new IncomingMessage(new Socket()), { url: undefined, method: undefined });
  const [seen, error] = [new Array<string>(), new Error('the routes broke')];
  const reported = Promise.withResolvers<[unknown, Readonly<Record<string, string>>]>();
  const reporter: ErrorReporter = {
    report: (failure, context) => {
      reported.resolve([failure, context]);
    },
  };
  const fetch = (request: Request): Promise<Response> => {
    seen.push(`${request.method} ${request.url}`);
    return Promise.reject(error);
  };
  listener(fetch, reporter)(incoming, new ServerResponse(incoming));
  assert.deepEqual(await reported.promise, [error, { source: 'server', client: '' }]);
  assert.deepEqual(seen, ['GET http://localhost/']);
});
