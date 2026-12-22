// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A request the server refused the person: nobody is signed in any more, or they may not do this here.
 */
export class NoAccessError extends Error {
  override readonly name = 'NoAccessError';
}
