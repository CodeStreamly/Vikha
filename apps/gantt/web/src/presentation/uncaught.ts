// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Errors nothing caught: the listeners of the window's `error` and `unhandledrejection` events, each reporting.
 */
import type { ErrorReporter } from '../application/ports.ts';

/** The part of an `error` event a report reads. */
interface ThrownEvent {
  readonly error: unknown;
  readonly message: string;
  readonly filename: string;
  readonly lineno: number;
}

/** The part of an `unhandledrejection` event a report reads. */
interface RejectedEvent {
  readonly reason: unknown;
}

/** One listener per window event, named as the event is. */
interface UncaughtListeners {
  readonly error: (event: ThrownEvent) => void;
  readonly unhandledrejection: (event: RejectedEvent) => void;
}

/** The listeners that report every error the page throws and every promise it lets reject without a handler. */
export function uncaughtListeners(reporter: ErrorReporter): UncaughtListeners {
  return {
    error: (event) => {
      const where = `${event.filename}:${String(event.lineno)}`;
      reporter.report(event.error ?? event.message, { source: 'window error', where });
    },
    unhandledrejection: (event) => {
      reporter.report(event.reason, { source: 'unhandled rejection' });
    },
  };
}

/** A window whose uncaught errors can be listened to, as the page's and the consent window's roots hand it. */
interface UncaughtTarget {
  addEventListener(type: 'error', listener: (event: ThrownEvent) => void): void;
  addEventListener(type: 'unhandledrejection', listener: (event: RejectedEvent) => void): void;
}

/** Report every error the window throws and every promise it lets reject without a handler. */
export function listenUncaught(target: UncaughtTarget, reporter: ErrorReporter): void {
  const listeners = uncaughtListeners(reporter);
  target.addEventListener('error', listeners.error);
  target.addEventListener('unhandledrejection', listeners.unhandledrejection);
}
