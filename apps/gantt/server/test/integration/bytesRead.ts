// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * How many bytes the database sends while a test's call runs: a hosted one is paid for, or limited, by them.
 *
 * @remarks
 * A count of queries (`queriesOf`) does not see a table read whole in one query. Counted on the sockets themselves, so
 * whatever asks the database is counted, the queue of jobs and the listening connection too.
 */
import assert from 'node:assert/strict';
import { Socket } from 'node:net';
import { vi } from 'vitest';

/** What every one of these sockets brought till now. */
function broughtIn(sockets: readonly unknown[]): number {
  return [...new Set(sockets)].reduce<number>((sum, one) => sum + (one instanceof Socket ? one.bytesRead : 0), 0);
}

/**
 * What tells how many bytes the database sends while a call runs, on the connections opened since this was asked for.
 *
 * @remarks
 * A test file asks for its own as it is read, before it connects to a database: Vitest takes back at the end of a file
 * what was watched in it. A count that watches no connection would find every reading small, so it is refused: after the
 * call one of the watched connections must still be open.
 */
export function bytesCounted(): (call: () => Promise<unknown>) => Promise<number> {
  const opened = vi.spyOn(Socket.prototype, 'connect');
  return async (call) => {
    const before = broughtIn(opened.mock.contexts);
    await call();
    const watched = opened.mock.contexts.filter((one) => one instanceof Socket && !one.destroyed);
    assert.notEqual(watched.length, 0, 'no open connection is watched, so what the database sent is not counted');
    return broughtIn(opened.mock.contexts) - before;
  };
}
