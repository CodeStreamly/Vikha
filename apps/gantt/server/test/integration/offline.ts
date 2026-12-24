// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** HTTP for a wired copy that must reach nobody: every adapter that sends with `fetchSend` finds no network. */
import type * as Http from '../../src/infrastructure/http.ts';

/** The module this reads as it is, but its sender refuses every request, as with no network. */
export async function offline(original: () => Promise<typeof Http>): Promise<typeof Http> {
  return { ...(await original()), fetchSend: () => Promise.reject(new Error('no network in this test')) };
}
