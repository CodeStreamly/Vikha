// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Whether the copy answers over https, asked from a page of the same copy over http.
 *
 * @remarks
 * Over https the copy is another origin, so the answer is opaque (`no-cors`): that it came, over a certificate the
 * browser trusts, is all the page needs. No cookie goes with the request.
 */

/** How long the copy has to answer, so a port that drops requests does not hold the page. */
const LIMIT_MS = 3000;

/** The request the probe sends. */
interface ProbeRequest {
  readonly mode: 'no-cors';
  readonly cache: 'no-store';
  readonly credentials: 'omit';
  readonly signal: AbortSignal;
}

/** Ask the address over https: resolves once anything answers; rejects when nothing does in time. */
export function httpsProbe(
  fetchFn: (input: string, init: ProbeRequest) => Promise<unknown>,
): (url: string) => Promise<void> {
  return async (url) => {
    const signal = AbortSignal.timeout(LIMIT_MS);
    await fetchFn(url, { mode: 'no-cors', cache: 'no-store', credentials: 'omit', signal });
  };
}
