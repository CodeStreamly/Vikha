// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The real sender and the real waits: a request goes out with its method, headers and body, and the answer is
 * read whole; waits sleep and lines go to stderr.
 */
import assert from 'node:assert/strict';
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test, vi } from 'vitest';
import { fetchSend, REAL_WAITING } from '../../src/infrastructure/http.ts';
import { makeRequest } from '../factories.ts';

/** A local server answering 201 with a header and echoing what it was sent; the requests it saw kept. */
async function echo<T>(body: (url: string, seen: string[]) => Promise<T>): Promise<T> {
  const seen: string[] = [];
  const server = createServer((request: IncomingMessage, response) => {
    let sent = '';
    request.on('data', (chunk: Buffer) => (sent += chunk.toString()));
    request.on('end', () => {
      seen.push(`${request.method ?? ''} ${String(request.headers['x-asked'] ?? '')} ${sent}`);
      response.writeHead(201, { 'Retry-After': '5' }).end(`echo ${sent}`);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address: AddressInfo | string | null = server.address();
  try {
    return await body(
      `http://127.0.0.1:${String(typeof address === 'object' && address !== null ? address.port : 0)}/`,
      seen,
    );
  } finally {
    server.close();
  }
}

test('a request goes out with its method, headers and body, and its answer is read whole', async () => {
  const [posted, got, seen] = await echo(async (url, kept) => [
    await fetchSend(makeRequest(url, { method: 'POST', headers: { 'X-Asked': 'yes' }, body: 'a=1' })),
    await fetchSend(makeRequest(url)),
    kept,
  ]);
  assert.deepEqual(
    [posted.status, posted.text, posted.header('Retry-After'), posted.header('X-None')],
    [201, 'echo a=1', '5', null],
  );
  assert.equal(got.text, 'echo ');
  assert.deepEqual(seen, ['POST yes a=1', 'GET  ']);
});

test('the real waits sleep and say their line on stderr', async () => {
  const written = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
  REAL_WAITING.say('waiting 10 s');
  const started = Date.now();
  await REAL_WAITING.sleep(0.05);
  assert.ok(Date.now() - started >= 40);
  assert.deepEqual(written.mock.calls, [['waiting 10 s\n']]);
  written.mockRestore();
});
