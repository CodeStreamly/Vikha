// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * How many bytes the database sends while a test's call runs: a hosted one is paid for, or limited, by them.
 *
 * @remarks
 * A count of queries (`queriesOf`) does not see a table read whole in one query. Counted on the sockets themselves, so
 * whatever asks the database is counted, the queue of jobs and the listening connection too. Import it before the
 * database is connected to: a connection opened earlier is not seen.
 */
import { Socket } from 'node:net';
import { vi } from 'vitest';

/** Every socket opened since this module was read. */
const opened = vi.spyOn(Socket.prototype, 'connect');

/** What every socket opened till now brought. */
function broughtInAll(): number {
  const sockets = new Set<unknown>(opened.mock.contexts);
  return [...sockets].reduce<number>((sum, one) => sum + (one instanceof Socket ? one.bytesRead : 0), 0);
}

/** How many bytes the database sends while the call runs. */
export async function bytesOf(call: () => Promise<unknown>): Promise<number> {
  const before = broughtInAll();
  await call();
  return broughtInAll() - before;
}
