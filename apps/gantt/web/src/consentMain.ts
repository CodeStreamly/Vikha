// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The consent window's composition root: the copy's consent endpoint wired to the design system's ClientConsent.
 *
 * @remarks
 * Bundled into `dist/consent.js`, loaded by `consent.html`, which the server sends for `/mcp/authorize`.
 */
import { allowClient, cancelClient, openConsent } from './application/consent.ts';
import { httpConsent } from './infrastructure/httpConsent.ts';
import { consoleLine, serverReporter } from './infrastructure/telemetry/serverReporter.ts';
import { mountConsent } from './presentation/consent.ts';
import { listenUncaught } from './presentation/uncaught.ts';

const reporter = serverReporter((input, init) => window.fetch(input, init), consoleLine);
listenUncaught(window, reporter);
const server = httpConsent((input, init) => window.fetch(input, init));
const ports = {
  server,
  reporter,
  go: (url: string) => {
    window.location.assign(url);
  },
};

void mountConsent({
  window,
  open: (request) => openConsent({ ...ports, place: window.location.host }, request),
  allow: (request, choice) => allowClient(ports, request, choice),
  cancel: (request) => cancelClient(ports, request),
}).catch((error: unknown) => {
  reporter.report(error, { action: 'open the consent window' });
});
