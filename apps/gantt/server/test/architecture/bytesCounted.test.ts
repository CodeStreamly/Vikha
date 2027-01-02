// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A count of what the database sent is given only while a connection is watched: most tests that count ask whether a
 * reading was small, which a count that watches nothing would answer with yes.
 */
import assert from 'node:assert/strict';
import { Socket } from 'node:net';
import { afterEach, test, vi } from 'vitest';
import { bytesCounted } from '../integration/bytesRead.ts';

/** A connection that says itself how much it brought. */
class Line extends Socket {
  override bytesRead = 0;
}

afterEach(() => {
  vi.restoreAllMocks();
});

test('what an open connection brings while the call runs is counted, and nothing it brought before', async () => {
  vi.spyOn(Socket.prototype, 'connect').mockReturnThis();
  const bytesOf = bytesCounted();
  const line = new Line().connect('database');
  line.bytesRead = 40;
  const brought = await bytesOf(() => Promise.resolve((line.bytesRead += 300)));
  assert.equal(brought, 300);
});

test('a count that watches no open connection is refused, where it would find every reading small', async () => {
  vi.spyOn(Socket.prototype, 'connect').mockReturnThis();
  const bytesOf = bytesCounted();
  const nothing = (): Promise<void> => Promise.resolve();
  await assert.rejects(bytesOf(nothing), /no open connection/u);
  new Line().connect('database').destroy();
  await assert.rejects(bytesOf(nothing), /no open connection/u);
});
