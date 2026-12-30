// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The consent window's composition root: the copy's consent endpoint wired to the design system's ClientConsent, and the
 * ways into the copy for a person not signed in.
 *
 * @remarks
 * Bundled into `dist/consent.js`, loaded by `consent.html`, which the server sends for `/mcp/authorize` and `/connect`.
 */
import { allowClient, cancelClient, openConsent, withChoice } from './application/consent.ts';
import type { PageSession } from './application/session.ts';
import { httpConsent } from './infrastructure/httpConsent.ts';
import { httpEntry } from './infrastructure/httpEntry.ts';
import { consoleLine, serverReporter } from './infrastructure/telemetry/serverReporter.ts';
import { tabAwayChoice } from './infrastructure/tabAwayChoice.ts';
import { mountConsent } from './presentation/consent.ts';
import { leaveToSignIn } from './presentation/signInAway.ts';
import { mountSignInHere } from './presentation/signInHere.ts';
import { listenUncaught } from './presentation/uncaught.ts';

/** The browser's fetch, as every server call of the window takes it. */
const fetchHere = (input: string, init: RequestInit): Promise<Response> => window.fetch(input, init);
const reporter = serverReporter(fetchHere, consoleLine);
listenUncaught(window, reporter);
const ports = {
  server: httpConsent(fetchHere),
  reporter,
  go: (url: string) => {
    window.location.assign(url);
  },
};
const { session, enter } = httpEntry(fetchHere, reporter);
const askToSignIn = (signedOut: PageSession, page: string): void => {
  mountSignInHere(window, signedOut, { enter, page });
};

/** What was chosen before a sign-in from the window, kept in this tab. */
const away = tabAwayChoice(window.sessionStorage, { clock: () => new Date(), reporter });

void mountConsent({
  window,
  open: async (request, at) => {
    const opened = await openConsent({ ...ports, session, askToSignIn }, request);
    return opened && withChoice(opened, away, at);
  },
  allow: (request, choice) => allowClient(ports, request, choice),
  cancel: (request) => cancelClient(ports, request),
  signIn: leaveToSignIn(window, away),
}).catch((error: unknown) => {
  reporter.report(error, { action: 'open the consent window' });
});
