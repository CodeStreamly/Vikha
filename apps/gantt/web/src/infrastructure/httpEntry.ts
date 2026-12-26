// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The way into the copy a page of its own has (the consent window, the workspace's delete): the server's sessions, and
 * entering by name over them.
 */
import type { ErrorReporter } from '../application/ports.ts';
import type { SessionSource } from '../application/session.ts';
import { enteringBy, type Enter } from '../application/who.ts';
import { httpSession } from './httpSession.ts';
import { httpWho } from './httpWho.ts';
import type { Fetch } from './serverAnswer.ts';

/** The server's sessions, and entering under a name. */
interface Entry {
  readonly session: SessionSource;
  readonly enter: Enter;
}

/** The sessions and the entry by name of the copy this fetch reaches, an entry's failure sent to `reporter`. */
export function httpEntry(fetchFn: Fetch<'GET' | 'POST'>, reporter: ErrorReporter): Entry {
  const [who, sessions] = [httpWho(fetchFn), httpSession(fetchFn)];
  return { session: sessions, enter: enteringBy({ who, sessions, reporter }) };
}
