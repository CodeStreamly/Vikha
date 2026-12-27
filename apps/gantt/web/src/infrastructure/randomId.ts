// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** An id nobody else gives: a random UUID, version 4. */

/** How many random bytes an id is made from. */
const BYTES = 16;

/**
 * A new id.
 *
 * @remarks
 * `crypto.randomUUID` is only there over https or on the machine itself, and a copy may be opened over http.
 */
export function randomId(): string {
  const digits = [...crypto.getRandomValues(new Uint8Array(BYTES))]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
  return digits.replace(/^(.{8})(.{4}).(.{3}).(.{3})(.{12})$/u, '$1-$2-4$3-8$4-$5');
}
