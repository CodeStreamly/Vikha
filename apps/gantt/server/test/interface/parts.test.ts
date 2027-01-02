// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The interface's parts on their own: the page's files, host names, error lines; and the routes when a use case
 * fails in a way nobody expected or a refresh succeeds.
 */
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer, get as httpGet, IncomingMessage, ServerResponse } from 'node:http';
import { Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'vitest';
import { z } from 'zod';
import { PlanService } from '../../src/application/refresh.ts';
import { JiraCache } from '../../src/infrastructure/atlassian/cache.ts';
import { TomlTeamFile } from '../../src/infrastructure/files.ts';
import { hostOf } from '../../src/interface/answering.ts';
import { firstLine, invalid } from '../../src/interface/bodies.ts';
import { listener } from '../../src/interface/server.ts';
import { contentType, staticFile } from '../../src/interface/static.ts';
import { NoCredentials } from '../../src/infrastructure/atlassian/cachedItems.ts';
import { askInMemory } from '../askedInMemory.ts';
import { folder, get, KeptReports, running, services } from '../serving.ts';
import { FIXTURES, loadedPayments } from '../support.ts';

/** A site folder with a page file, a sub-folder, a secret beside it and a link out to that secret. */
function site(): readonly [string, string] {
  const root = mkdtempSync(join(tmpdir(), 'vikha-static-'));
  const page = join(root, 'site');
  mkdirSync(join(page, 'fonts'), { recursive: true });
  writeFileSync(join(page, 'a.js'), 'x');
  writeFileSync(join(root, 'secret.txt'), 'no');
  symlinkSync(join(root, 'secret.txt'), join(page, 'out.txt'));
  return [root, page];
}

test('the page files stay inside their folder', () => {
  const [root, page] = site();
  assert.equal(staticFile(page, '/a.js'), join(realpathSync(page), 'a.js'));
  assert.deepEqual(
    ['/../secret.txt', '/', '/fonts', '/out.txt', '/a\0b.js', '/none.js'].map((path) => staticFile(page, path)),
    [null, null, null, null, null, null],
  );
  assert.equal(staticFile(join(root, 'missing'), '/a.js'), null);
});

test('each kind of page file has its content type', () => {
  assert.deepEqual(['a.html', 'a.js', 'a.woff2', 'a.png', 'a.ico', 'a.webmanifest', 'a.bin'].map(contentType), [
    'text/html; charset=utf-8',
    'text/javascript; charset=utf-8',
    'font/woff2',
    'image/png',
    'image/x-icon',
    'application/manifest+json',
    'application/octet-stream',
  ]);
});

test('the host a header names', () => {
  assert.deepEqual(['LOCALHOST:63200', 'https://Vikha.local', 'http://[', '', undefined].map(hostOf), [
    'localhost',
    'vikha.local',
    '',
    '',
    '',
  ]);
});

test('an error as one readable line, and what is wrong with a body', () => {
  const zod = z.object({ a: z.string() }).safeParse({ a: 1 }).error;
  assert.deepEqual(
    [firstLine(new Error('\nsecond line')), firstLine(new TypeError('')), firstLine('text'), firstLine(zod)],
    ['second line', 'TypeError', 'text', 'Invalid input: expected string, received number'],
  );
  assert.equal(
    invalid('receipt', new SyntaxError('Unexpected token')),
    'not a receipt the chart sends: Unexpected token',
  );
  const twice = z.string().min(3, 'Too short').regex(/^A/u, 'No capital').safeParse('b').error;
  assert.equal(invalid('receipt', twice), 'not a receipt the chart sends: Too short No capital');
});

test('what is wrong with a body keeps every sign of the page’s own words', () => {
  const unknown = z.object({}).strict().safeParse({ 'paid ✖ late': 1 }).error;
  assert.equal(invalid('receipt', unknown), 'not a receipt the chart sends: Unrecognized key: "paid ✖ late"');
});

test('a use case that fails unexpectedly is answered 500 on the routes that write', async () => {
  const [root, reporter] = [folder(), new KeptReports()];
  const served = await services(root, reporter);
  const broken = new Error('broken');
  served.money.save = () => Promise.reject(broken);
  served.settings.keep = () => Promise.reject(broken);
  const receipt = JSON.stringify({
    payment: { received: [] },
    seen: 0,
    change: { action: 'receipt.delete', by: 'dev-1', comment: '', summary: 'Removed' },
  });
  const statuses = await running(served, root, async (url) => [
    (await get(`${url}/api/payments/PL-1`, { method: 'POST', body: receipt }))[0],
    (await get(`${url}/api/settings`, { method: 'PUT', body: '{"settings": {}, "version": null}' }))[0],
  ]);
  assert.deepEqual(statuses, [500, 500]);
  assert.deepEqual(
    reporter.reports.map(([error]) => error),
    [broken, broken],
  );
});

test('an answer that cannot be made closes the connection and is reported', async () => {
  const reporter = new KeptReports();
  const broken = new Error('broken');
  const server = createServer(listener(() => Promise.reject(broken), reporter));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const port = typeof address === 'object' && address !== null ? address.port : 0;
  await assert.rejects(fetch(`http://127.0.0.1:${String(port)}/`));
  server.close();
  assert.deepEqual(reporter.reports, [[broken, { source: 'server', client: '127.0.0.1' }]]);
});

test('an answer still being written reaches the client part by part, as an event stream does', async () => {
  const body = new ReadableStream<Uint8Array>({
    start: (controller) => {
      controller.enqueue(new TextEncoder().encode('event: first\n\n'));
    },
  });
  const server = createServer(listener(() => Promise.resolve(new Response(body)), new KeptReports()));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const port = typeof address === 'object' && address !== null ? address.port : 0;
  const first = await new Promise<string>((resolve, reject) => {
    const asked = httpGet(`http://127.0.0.1:${String(port)}/`, (answer) => {
      answer.once('data', (chunk: Buffer) => {
        resolve(chunk.toString());
        asked.destroy();
      });
    });
    asked.once('error', reject);
  });
  server.closeAllConnections();
  server.close();
  assert.equal(first, 'event: first\n\n');
});

/** An event stream that sends its first event and never ends, telling `onLeft` when its client left. */
function endless(onLeft: () => void): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start: (controller) => {
      controller.enqueue(new TextEncoder().encode('event: first\n\n'));
    },
    cancel: onLeft,
  });
}

/** An answer that breaks off with this error. */
function breaking(error: Error): ReadableStream<Uint8Array> {
  return new ReadableStream({
    pull: (controller) => {
      controller.error(error);
    },
  });
}

test('a client that leaves before its answer ends is not reported; an answer that breaks off itself is', async () => {
  const broken = Object.assign(new Error('broken'), { code: 'EPIPE' });
  const [reporter, left] = [new KeptReports(), Promise.withResolvers<null>()];
  const leave = (): void => {
    left.resolve(null);
  };
  const answer = (request: Request): Promise<Response> =>
    Promise.resolve(new Response(request.url.endsWith('/breaking') ? breaking(broken) : endless(leave)));
  const server = createServer(listener(answer, reporter));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const url = `http://127.0.0.1:${String(typeof address === 'object' && address !== null ? address.port : 0)}`;
  const leaving = httpGet(`${url}/endless`, (stream) => {
    stream.once('data', () => leaving.destroy());
  });
  leaving.on('error', () => undefined);
  await left.promise;
  await assert.rejects(fetch(`${url}/breaking`).then((reply) => reply.text()));
  server.closeAllConnections();
  server.close();
  assert.deepEqual(
    reporter.reports.map(([error]) => error),
    [broken],
  );
});

test('a client that left before its answer was ready: the answer is let go, and nothing is reported', async () => {
  const [reporter, left] = [new KeptReports(), Promise.withResolvers<null>()];
  const incoming = Object.assign(new IncomingMessage(new Socket()), { url: '/endless', method: 'GET' });
  const outgoing = new ServerResponse(incoming);
  const answer = (): Promise<Response> => {
    outgoing.destroy();
    const leave = (): void => {
      left.resolve(null);
    };
    return Promise.resolve(new Response(endless(leave)));
  };
  listener(answer, reporter)(incoming, outgoing);
  await left.promise;
  assert.deepEqual(reporter.reports, []);
});

test('what is asked, with a body or without, is told once its answer is closed, and not before', async () => {
  const [before, closed] = [new Array<boolean>(), new Array<Promise<unknown>>()];
  const answer = async (request: Request): Promise<Response> => {
    closed.push(once(request.signal, 'abort'));
    const text = await request.text();
    before.push(request.signal.aborted);
    return new Response(text);
  };
  const server = createServer(listener(answer, new KeptReports()));
  const answers = [await askInMemory(server, 'GET /').answer, await askInMemory(server, 'POST /', 'asked').answer];
  assert.deepEqual(
    [answers, before],
    [
      [
        [200, ''],
        [200, 'asked'],
      ],
      [false, false],
    ],
  );
  assert.equal((await Promise.all(closed)).length, 2);
});

test('an answer with no body ends at once, with its status', async () => {
  const empty = (): Promise<Response> => Promise.resolve(new Response(null, { status: 204 }));
  const server = createServer(listener(empty, new KeptReports()));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const port = typeof address === 'object' && address !== null ? address.port : 0;
  const answered = await new Promise<[number | undefined, string]>((resolve, reject) => {
    const asked = httpGet(`http://127.0.0.1:${String(port)}/`, (answer) => {
      const parts: Buffer[] = [];
      answer.on('data', (chunk: Buffer) => parts.push(chunk));
      answer.once('end', () => {
        resolve([answer.statusCode, Buffer.concat(parts).toString()]);
      });
    });
    asked.once('error', reject);
  });
  server.close();
  assert.deepEqual(answered, [204, '']);
});

test('a refresh that succeeds answers the new plan', async () => {
  const root = folder();
  const cache = new JiraCache(join(root, 'data', 'jira'));
  cache.writeState({ asOf: '2026-12-03T19:40', updated: {} });
  const tasks = Object.assign(new NoCredentials(cache), { pull: () => Promise.resolve() });
  const plan = new PlanService({
    tasks,
    team: new TomlTeamFile(`${FIXTURES}config.toml`),
    clock: { today: () => '2026-12-03', minute: () => '2026-12-03T20:15' },
    ...{ payments: await loadedPayments(), reporter: new KeptReports() },
  });
  const [status, body] = await running({ ...(await services(root, new KeptReports())), plan }, root, (url) =>
    get(`${url}/api/refresh`, { method: 'POST' }),
  );
  assert.equal(status, 200);
  assert.ok('plan' in body && 'notes' in body);
});
