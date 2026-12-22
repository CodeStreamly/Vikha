// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A page opened over http moves to the same address over https: the session's cookies are `Secure`, so over http a
 * browser drops them and nobody can enter.
 *
 * @remarks
 * The page moves, not the server: the server is reached over plain HTTP either way, and what tells it the browser's
 * scheme is up to the proxy before it, while the page's own address always says it, so a page over https never moves
 * again. It moves only once the copy answers over https, so a copy with no https still opens and entering says why it
 * cannot work (`who.ts`). On the machine's own names browsers keep the cookies over http, and there is no https.
 */
import { orReported } from './fallback.ts';
import type { ErrorReporter } from './ports.ts';

/** The machine's own names, as a URL writes them. */
const OWN = new Set(['localhost', '127.0.0.1', '[::1]']);

/** What answers over https on the copy, whoever asks. */
const HEALTH = '/health';

/** The page's address, how the copy is asked for over https (a rejection: it does not answer), where failures go. */
interface Moving {
  readonly location: { readonly href: string; replace(url: string): void };
  readonly probe: (url: string) => Promise<void>;
  readonly reporter: ErrorReporter;
}

/** The same address over https; null when the page is over https already, or on the machine's own names. */
export function secureAddress(href: string): string | null {
  const url = new URL(href);
  if (url.protocol !== 'http:' || OWN.has(url.hostname) || url.hostname.endsWith('.localhost')) return null;
  url.protocol = 'https:';
  return url.href;
}

/** Move the page to the same address over https when the copy answers there: whether it is moving. */
export async function moveToHttps({ location, probe, reporter }: Moving): Promise<boolean> {
  const secure = secureAddress(location.href);
  if (secure === null) return false;
  const answers = (): Promise<boolean> => probe(new URL(HEALTH, secure).href).then(() => true);
  const isThere = await orReported(answers, reporter, { action: 'look for the copy over https' });
  if (isThere === null) return false;
  location.replace(secure);
  return true;
}
