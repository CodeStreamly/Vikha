// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * How a server closes, and what closes after it: the steps run in turn once the server has closed, each failure
 * reported and the next step still taken.
 */
import type { Server } from 'node:http';
import type { ErrorReporter } from '../application/ports.ts';

/** One thing that closes: the queues, the database. */
type Step = () => Promise<void>;

/** A running server, and the promise that settles once it and everything after it have closed. */
export interface Serving {
  readonly server: Server;
  readonly stopped: Promise<void>;
  /** Ends the answers kept open for as long as the server serves, just before it closes, so they do not hold it. */
  readonly ending?: () => void;
}

/** Run each step in turn; a failure is reported and the next step still runs. */
async function inTurn(steps: readonly Step[], reporter: ErrorReporter): Promise<void> {
  for (const step of steps) {
    try {
      await step();
    } catch (error: unknown) {
      reporter.report(error, { source: 'shutdown' });
    }
  }
}

/** The server, closing these steps in turn after it closes. */
export function servingUntilClosed(server: Server, steps: readonly Step[], reporter: ErrorReporter): Serving {
  const stopped = new Promise<void>((resolve) => {
    server.once('close', () => {
      resolve(inTurn(steps, reporter));
    });
  });
  return { server, stopped };
}

/**
 * Close the server: idle connections at once (Node's own `close`), the ones still answering (an agent's open stream)
 * after this many milliseconds.
 */
export function closeWithin(server: Server, grace: number): void {
  const ending = setTimeout(() => {
    server.closeAllConnections();
  }, grace);
  server.once('close', () => {
    clearTimeout(ending);
  });
  server.close();
}
