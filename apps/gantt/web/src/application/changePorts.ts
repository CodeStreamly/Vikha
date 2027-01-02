// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The server's stream of changes as the page hears it; `changes.ts` follows it. */

/**
 * What the stream tells: where the person stands, that it is alive, that they may follow no more, that it ended for good.
 *
 * @remarks
 * A `beat` carries when the tasks were last read, as the plan writes it (`2026-12-03T14:05`), where a source of them is
 * read: a pull that brought nothing new is told by nothing else. A server that carries none in it tells each pull as a
 * change.
 */
export type Told =
  | { readonly kind: 'now' | 'changed'; readonly mark: string }
  | { readonly kind: 'beat'; readonly readAt?: string }
  | { readonly kind: 'gone' | 'lost' };

/** The server's stream of changes (`GET /api/changes`). */
export interface ChangeStream {
  /**
   * Open the stream and hear what it tells, until the function returned closes it.
   *
   * @remarks
   * It connects again by itself after a break; `lost` says it will not: the server refused it or answered no stream.
   */
  open(hear: (told: Told) => void): () => void;
}
