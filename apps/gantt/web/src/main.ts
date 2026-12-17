// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The composition root: the server as the source of the plan, settings, payments and procurements, wired to the page.
 *
 * @remarks
 * Bundled into `dist/host.js`.
 */
import { saveCost } from './application/costs.ts';
import { open, refresh } from './application/loadPlan.ts';
import { officialRate, saveReceipt } from './application/payments.ts';
import { SettingsKeeper, startPage } from './application/settings.ts';
import { readUpdates, startUpdate, type Following } from './application/updates.ts';
import type { ServerUpdates } from '@vikha/domain';
import { httpUpdates } from './infrastructure/httpUpdates.ts';
import { versionProps } from './presentation/versionProps.ts';
import { httpPayments } from './infrastructure/httpPayments.ts';
import { httpPlanSource } from './infrastructure/httpPlanSource.ts';
import { httpSettings } from './infrastructure/httpSettings.ts';
import { consoleLine, serverReporter } from './infrastructure/telemetry/serverReporter.ts';
import { mountPage } from './presentation/ganttPage.ts';
import { staleNotice, type Notice } from './presentation/notice.ts';
import { uncaughtListeners } from './presentation/uncaught.ts';

const reporter = serverReporter((input, init) => window.fetch(input, init), consoleLine);
const uncaught = uncaughtListeners(reporter);
window.addEventListener('error', uncaught.error);
window.addEventListener('unhandledrejection', uncaught.unhandledrejection);
const source = httpPlanSource((input, init) => window.fetch(input, init));
const settings = httpSettings((input, init) => window.fetch(input, init));
const payments = httpPayments((input, init) => window.fetch(input, init));
/** The note shown beside the chart, and how many were shown, so each new one is told from the last. */
const notes: { shown: Notice | null; count: number } = { shown: null, count: 0 };
const keeper = new SettingsKeeper(settings, (refused) => {
  notes.count += 1;
  notes.shown = staleNotice(notes.count, refused.message, () => {
    window.location.reload();
  });
  draw(...last);
});
/** How often an open page asks about versions: every five minutes, as long as the server keeps the release list. */
const VERSION_CHECK_MS = 300_000;
const updatesSource = httpUpdates((input, init) => window.fetch(input, init));
/** The server's last answer about versions, and the page's own version: the one it was built from. */
const versions: { updates: ServerUpdates | null; page: string } = { updates: null, page: VIKHA_PAGE_VERSION };
/** The page as last drawn, so a new answer about versions draws it again. */
let last: Parameters<typeof draw> = ['loading', null];
const following: Following = {
  source: updatesSource,
  wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  reload: () => {
    window.location.reload();
  },
  draw: (updates) => {
    versions.updates = updates;
    draw(...last);
  },
  reporter,
};
const onUpdate = (): void => {
  if (versions.updates !== null) void startUpdate(following, versions.updates);
};
const draw = mountPage({
  window,
  versionProps: () => versionProps(versions.updates, versions.page, onUpdate),
  today: new Date().toISOString().slice(0, 10),
  onRefresh: () => refresh(source),
  /**
   * A change the server refused rejects into `unhandledrejection`, which goes to the reporter.
   *
   * @remarks
   * The page keeps the change in its own state either way; one refused as stale is shown in the Toast instead.
   */
  onSettings: (reported) => void keeper.keep(reported),
  onPaymentSave: (payment, change) => saveReceipt(payments, payment, change),
  getRate: officialRate(payments, reporter),
  onCostSave: (cost, change) => saveCost(payments, cost, change),
  notice: () => notes.shown,
  onNoticeDone: () => {
    notes.shown = null;
    draw(...last);
  },
});
void startPage(
  { keeper, reporter },
  () => open(source, reporter),
  (...state) => {
    last = state;
    draw(...state);
  },
);
/** Read the server's versions again and draw them. */
const readVersions = (): Promise<void> =>
  readUpdates(updatesSource, reporter).then((updates) => {
    versions.updates = updates ?? versions.updates;
    draw(...last);
  });
void readVersions();
setInterval(() => void readVersions(), VERSION_CHECK_MS);
