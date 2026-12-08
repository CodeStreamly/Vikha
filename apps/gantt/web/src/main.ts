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
import { mountPage } from './presentation/ganttPage.ts';

const source = httpPlanSource((input, init) => window.fetch(input, init));
const settings = httpSettings((input, init) => window.fetch(input, init));
const payments = httpPayments((input, init) => window.fetch(input, init));
const draw = mountPage({
  window,
  today: new Date().toISOString().slice(0, 10),
  onRefresh: () => refresh(source),
  /**
   * A change the server refused rejects into `unhandledrejection`, which the browser reports.
   *
   * @remarks
   * The page keeps the change in its own state either way; the design system has no message for the viewer here.
   */
  onSettings: (reported) => void keepSettings(settings, reported),
  onPaymentSave: (payment, change) => saveReceipt(payments, payment, change),
  getRate: (date, currency) => nbuRate(payments, date, currency),
  onCostSave: (cost, change) => saveCost(payments, cost, change),
});
void startPage(settings, () => open(source), draw);
