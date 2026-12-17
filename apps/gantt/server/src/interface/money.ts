// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The routes that write: the settings, money received, procurements and fees, NBU rates, and the page's reports.
 */
import type { Hono } from 'hono';
import { isDay } from '../domain/days.ts';
import { NotFoundError } from '../application/money.ts';
import { ConflictError } from '../domain/conflict.ts';
import { RefusedError } from '../domain/recording.ts';
import { failed, json, withBody, type Ctx, type Bound } from './answering.ts';
import {
  costSave,
  firstLine,
  invalid,
  isMalformed,
  MAX_BODY,
  MAX_REPORT,
  pageReport,
  paymentSave,
  settingsSave,
} from './bodies.ts';
import type { Services } from './services.ts';

/** A currency code. */
const CURRENCY = /^[A-Z]{3,5}$/u;

/** What a save is of: its answer's key, what a malformed body is not, and what a missing one is. */
interface Saving {
  readonly name: 'payment' | 'cost';
  readonly what: string;
  readonly missing: string;
}

/** Answer a save: the saved thing, or the error the page's form shows (400 malformed, 422 refused, 404, 409 stale). */
async function saved(c: Ctx, saving: Saving, save: (text: string) => Promise<unknown>): Promise<Response> {
  return withBody(c, MAX_BODY, (text) => savedAnswer(c, saving, () => save(text)));
}

/** The saved thing with 200, or the error the page's form shows for what went wrong. */
async function savedAnswer(c: Ctx, saving: Saving, save: () => Promise<unknown>): Promise<Response> {
  try {
    return json(c, 200, { [saving.name]: await save() });
  } catch (error: unknown) {
    if (isMalformed(error)) return json(c, 400, { error: invalid(saving.what, error) });
    if (error instanceof RefusedError) return json(c, 422, { error: error.message });
    if (error instanceof ConflictError) return json(c, 409, { error: error.message });
    if (error instanceof NotFoundError)
      return json(c, 404, { error: `no ${saving.missing} ${error.message} on the chart` });
    throw error;
  }
}

/**
 * The work's answer with 200; 409 with the message when it was sent over a version no longer kept; 400 with the
 * reason when `refused` names one for the error; any other error goes on.
 */
async function refusing(
  c: Ctx,
  work: () => Promise<Record<string, unknown>>,
  refused: (error: unknown) => string | null,
): Promise<Response> {
  try {
    return json(c, 200, await work());
  } catch (error: unknown) {
    if (error instanceof ConflictError) return json(c, 409, { error: error.message });
    const reason = refused(error);
    if (reason === null) throw error;
    return json(c, 400, { error: reason });
  }
}

/** What is wrong with the rate's query, or null when it asks for a day and a currency. */
function queryProblem(day: string, currency: string): string | null {
  if (!CURRENCY.test(currency) || !/^\d{4}-\d{2}-\d{2}$/u.test(day))
    return 'date=YYYY-MM-DD and currency=EUR are expected';
  return isDay(day) ? null : `${day} is not a day of the calendar`;
}

/** The NBU rate of a day in dollars per unit. */
async function rate(c: Ctx, services: Services): Promise<Response> {
  const day = c.req.query('date') ?? '';
  const currency = c.req.query('currency') ?? '';
  const problem = queryProblem(day, currency);
  if (problem !== null) return json(c, 400, { error: problem });
  const refused = (error: unknown): string | null => (error instanceof RefusedError ? error.message : null);
  try {
    return await refusing(c, async () => ({ rate: await services.rates.usdPer(day, currency) }), refused);
  } catch (error: unknown) {
    const name = error instanceof Error ? error.name : 'Error';
    return failed(c, services, { error, status: 502, message: `the NBU did not answer: ${name}` });
  }
}

/** The settings, kept for everyone over the version the page read; answered with their new version. */
function keepSettings(c: Ctx, services: Services): Promise<Response> {
  const refused = (error: unknown): string | null =>
    isMalformed(error) || error instanceof RangeError ? firstLine(error) : null;
  return withBody(c, MAX_BODY, (text) =>
    refusing(c, async () => ({ ...(await services.settings.keep(...settingsSave(text))) }), refused),
  );
}

/** The settings kept and their version; both null before anyone saved any. */
async function keptSettings(c: Ctx, services: Services): Promise<Response> {
  const kept = await services.settings.read();
  return json(c, 200, { settings: kept?.settings ?? null, version: kept?.version ?? null });
}

/** An error the page caught, reported. */
function pageError(c: Ctx, services: Services): Promise<Response> {
  return withBody(c, MAX_REPORT, (text) => reported(c, services, text));
}

/** The page's report sent to the error reporter (202), or 400 when it is not one. */
function reported(c: Ctx, services: Services, text: string): Response {
  const report = pageReport(text, c.get('requestId'));
  if (typeof report === 'string') return json(c, 400, { error: report });
  services.reporter.report(...report);
  return json(c, 202, { reported: c.get('requestId') });
}

/** The routes that write, and the rates. */
export function moneyRoutes(app: Hono<Bound>, services: Services): void {
  app.get('/api/settings', (c) => keptSettings(c, services));
  app.put('/api/settings', (c) => keepSettings(c, services));
  app.get('/api/rates', (c) => rate(c, services));
  app.post('/api/payments/:id{[A-Za-z0-9._-]{1,64}}', (c) => {
    const saving = { name: 'payment', what: 'receipt', missing: 'payment' } as const;
    return saved(c, saving, (text) => {
      const [seen, received, change] = paymentSave(text);
      return services.money.save({ id: c.req.param('id'), seen }, received, change);
    });
  });
  app.post('/api/costs', (c) => {
    const saving = { name: 'cost', what: 'procurement', missing: 'procurement' } as const;
    return saved(c, saving, (text) => services.costs.save(...costSave(text)));
  });
  app.post('/api/errors', (c) => pageError(c, services));
}
