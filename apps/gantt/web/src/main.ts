/**
 * The composition root: the server as the source of the plan, settings, payments and procurements, wired to the page.
 *
 * @remarks
 * Bundled into `dist/host.js`.
 */
import { saveCost } from './application/costs.ts';
import { open, refresh } from './application/loadPlan.ts';
import { nbuRate, saveReceipt } from './application/payments.ts';
import { keepSettings, startPage } from './application/settings.ts';
import { httpPayments } from './infrastructure/httpPayments.ts';
import { httpPlanSource } from './infrastructure/httpPlanSource.ts';
import { httpSettings } from './infrastructure/httpSettings.ts';
import { consoleLine, serverReporter } from './infrastructure/telemetry/serverReporter.ts';
import { mountPage } from './presentation/ganttPage.ts';
import { uncaughtListeners } from './presentation/uncaught.ts';

const reporter = serverReporter((input, init) => window.fetch(input, init), consoleLine);
const uncaught = uncaughtListeners(reporter);
window.addEventListener('error', uncaught.error);
window.addEventListener('unhandledrejection', uncaught.unhandledrejection);
const source = httpPlanSource((input, init) => window.fetch(input, init));
const settings = httpSettings((input, init) => window.fetch(input, init));
const payments = httpPayments((input, init) => window.fetch(input, init));
const draw = mountPage({
  window,
  today: new Date().toISOString().slice(0, 10),
  onRefresh: () => refresh(source),
  /**
   * A change the server refused rejects into `unhandledrejection`, which goes to the reporter.
   *
   * @remarks
   * The page keeps the change in its own state either way; the design system has no message for the viewer here.
   */
  onSettings: (reported) => void keepSettings(settings, reported),
  onPaymentSave: (payment, change) => saveReceipt(payments, payment, change),
  getRate: nbuRate(payments, reporter),
  onCostSave: (cost, change) => saveCost(payments, cost, change),
});
void startPage({ store: settings, reporter }, () => open(source, reporter), draw);
