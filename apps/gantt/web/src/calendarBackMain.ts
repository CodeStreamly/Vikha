// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The composition root of the page a calendar's account comes back to (#427), in the window it was chosen in.
 *
 * @remarks
 * Bundled into `dist/calendarBack.js`, loaded by `calendarBack.html`, which the server sends for `/auth/calendar`.
 */
import { consoleLine, serverReporter } from './infrastructure/telemetry/serverReporter.ts';
import { sayCameBack } from './presentation/accountWindow.ts';
import { listenUncaught } from './presentation/uncaught.ts';

listenUncaught(
  window,
  serverReporter((input, init) => window.fetch(input, init), consoleLine),
);
sayCameBack(window);
