// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Fake HTTP for the adapters' tests: answers made from JSON or text, and a recorder of the waits retries ask for.
 */
import type { HttpAnswer, HttpRequest, Waiting } from '../src/infrastructure/http.ts';

/** An answer with this JSON body (or text, when given a string), status and headers. */
export function answer(value: unknown = {}, status = 200, headers: Readonly<Record<string, string>> = {}): HttpAnswer {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return { status, header: (name) => headers[name] ?? null, text };
}

/** A sender giving this answer and keeping what it was asked. */
export function sender(given: HttpAnswer): readonly [(request: HttpRequest) => Promise<HttpAnswer>, HttpRequest[]] {
  const asked: HttpRequest[] = [];
  return [(request) => (asked.push(request), Promise.resolve(given)), asked];
}

/** Waits recorded instead of slept, lines said kept. */
export class RecordedWaits implements Waiting {
  readonly waits: number[] = [];
  readonly said: string[] = [];

  /** Record the wait. */
  sleep(seconds: number): Promise<void> {
    this.waits.push(seconds);
    return Promise.resolve();
  }

  /** Keep the line. */
  say(line: string): void {
    this.said.push(line);
  }
}
