// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The routes that write: the settings, money received, a payment's terms, procurements and fees, a project made and what one is called, NBU rates, and the page's reports.
 */
import type { Hono } from 'hono';
import { isDay } from '../domain/days.ts';
import { NotFoundError, type PaymentsService } from '../application/money.ts';
import { NotConnectedError } from '../application/ports.ts';
import { projectAdd, projectSave } from './projectBodies.ts';
import { ConflictError } from '../domain/conflict.ts';
import { DecisionRefusedError } from '../domain/deciding.ts';
import { NotAllowedError } from '../domain/members.ts';
import { NamingRefusedError, NOT_REMEMBERED } from '../domain/naming.ts';
import { LackingRightError } from '../domain/needs.ts';
import { TrackerProjectTakenError } from '../domain/pickedProjects.ts';
import { RefusedError } from '../domain/recording.ts';
import { RoleBeyondError } from '../domain/roleRefusals.ts';
import { OutOfReachError } from '../domain/seen.ts';
import { NotTheirsError } from '../domain/taskRights.ts';
import { failed, json, withBody, type Ctx, type Bound } from './answering.ts';
import { costSave, firstLine, invalid, isMalformed, MAX_BODY, MAX_REPORT, pageReport, settingsSave } from './bodies.ts';
import { paymentSave } from './paymentBodies.ts';
import { refusedWith } from './refusedWith.ts';
import type { Services } from './services.ts';
import { servicesIn } from './requestWorkspace.ts';
import { askingPerson } from './signIn.ts';
import { authorOf, type Asker } from '../application/author.ts';
import { keepSettings, readSettings, type SettingsSources } from '../application/sharedSettings.ts';
import { askerIn, makerIn, namingRightsIn, rightsIn } from './rights.ts';

/** A currency code. */
const CURRENCY = /^[A-Z]{3,5}$/u;

/** What a save is of: its answer's key, what a malformed body is not, and what a missing one is. */
interface Saving {
  readonly name:
    | 'payment'
    | 'cost'
    | 'project'
    | 'check'
    | 'problem'
    | 'mark'
    | 'timeOff'
    | 'person'
    | 'note'
    | 'work'
    | 'task'
    | 'role';
  readonly what: string;
  /** What is not there when it is not found: what is saved, unless said. */
  readonly missing?: string;
}

/** Answer a save: the saved thing, or the error the page's form shows (400 malformed, 422 refused, 404, 409 stale). */
export async function saved(c: Ctx, saving: Saving, save: (text: string) => Promise<unknown>): Promise<Response> {
  return withBody(c, MAX_BODY, (text) => savedAnswer(c, saving, () => save(text)));
}

/** The refusals a save answers with their message, each with its status. */
const REFUSALS = [
  [TrackerProjectTakenError, 409],
  [NotConnectedError, 409],
  [RefusedError, 422],
  [ConflictError, 409],
  [OutOfReachError, 403],
  [NamingRefusedError, 403],
  [LackingRightError, 403],
  [DecisionRefusedError, 403],
  [NotTheirsError, 403],
  [RoleBeyondError, 403],
  [NotAllowedError, 403],
] as const;

/** The saved thing with 200, or the error the page's form shows for what went wrong. */
async function savedAnswer(c: Ctx, saving: Saving, save: () => Promise<unknown>): Promise<Response> {
  try {
    return json(c, 200, { [saving.name]: await save() });
  } catch (error: unknown) {
    if (isMalformed(error)) return json(c, 400, { error: invalid(saving.what, error) });
    const status = REFUSALS.find(([kind]) => error instanceof kind)?.[1];
    if (status !== undefined && error instanceof Error)
      return json(c, status, { error: error.message, ...refusedWith(error) });
    if (error instanceof NotFoundError)
      return json(c, 404, { error: `no ${saving.missing ?? saving.name} ${error.message} on the chart` });
    throw error;
  }
}

/**
 * The work's answer with 200; 409 with the message when it was sent over a version no longer kept; 403 with it when it
 * is another's to make; 400 with the reason when `refused` names one for the error; any other error goes on.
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
    if (error instanceof OutOfReachError) return json(c, 403, { error: error.message });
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

/** Where the settings are read and kept, and who asks. */
function settingsOf(c: Ctx, services: Services): readonly [SettingsSources, Asker] {
  const { settings, plan, workspace } = services;
  return [{ settings, plans: plan, copy: workspace }, askerIn(c, services)];
}

/**
 * The settings, kept for everyone over the version the page read; answered with their new version, or 400 with why not.
 *
 * @security settings edit - a setting that is no project's or person's is changed only by one who sees every project
 * (403).
 */
function settingsKept(c: Ctx, services: Services): Promise<Response> {
  const refused = (error: unknown): string | null =>
    isMalformed(error) || error instanceof RangeError || error instanceof RefusedError ? firstLine(error) : null;
  const kept = async (text: string): Promise<Record<string, unknown>> => {
    const [sources, asker] = settingsOf(c, services);
    return { ...(await keepSettings(sources, asker, settingsSave(text))) };
  };
  return withBody(c, MAX_BODY, (text) => refusing(c, () => kept(text), refused));
}

/** The settings kept, as the person may see them, and their version; both null before anyone saved any. */
async function settingsRead(c: Ctx, services: Services): Promise<Response> {
  const kept = await readSettings(...settingsOf(c, services));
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

/**
 * The change from the page as it is recorded: by the person of the plan the request comes from, not the author it names.
 *
 * @security every person - a change's author is the caller as the server knows them, never one the body names.
 */
export async function authored<C extends { readonly by: string }>(c: Ctx, services: Services, change: C): Promise<C> {
  const person = askingPerson(c, services);
  return { ...change, by: await authorOf(services.workspace, person?.email ?? null, change.by) };
}

/** A payment's receipts, its new terms or what is said of its money kept, recorded by the person the request comes from. */
function savedPayment(c: Ctx, services: Services, id: string): Promise<Response> {
  const saving = { name: 'payment', what: 'receipt or payment change' } as const;
  return saved(c, saving, async (text) => {
    const sent = paymentSave(text);
    const opened = { id, seen: sent.seen, rights: rightsIn(c) };
    const money: PaymentsService = services.money;
    if ('said' in sent) return money.say(opened, await authored(c, services, sent.said));
    if ('asked' in sent && 'terms' in sent.asked && sent.asked.remember === true) namingRightsIn(c, NOT_REMEMBERED);
    return 'asked' in sent
      ? money.change(opened, sent.asked, await authored(c, services, sent.change))
      : money.save(opened, sent.received, await authored(c, services, sent.change));
  });
}

/** A procurement kept, recorded by the person the request comes from. */
async function savedCost(c: Ctx, services: Services): Promise<Response> {
  const saving = { name: 'cost', what: 'procurement', missing: 'procurement' } as const;
  return saved(c, saving, async (text) => {
    const [cost, change] = costSave(text);
    const recorded = await authored(c, services, change);
    return services.costs.save(cost, recorded, rightsIn(c));
  });
}

/** What a project is called kept, recorded by the person the request comes from. */
function savedProject(c: Ctx, services: Services, id: string): Promise<Response> {
  const saving = { name: 'project', what: 'project change' } as const;
  return saved(c, saving, async (text) => {
    const opened = { id, rights: namingRightsIn(c) };
    const { seen, asked, change } = projectSave(text);
    return services.projects.change({ ...opened, seen }, asked, await authored(c, services, change));
  });
}

/** A project made in Vikha or of the tracker's, recorded by the person the request comes from, who sees it from now on. */
function madeProject(c: Ctx, services: Services): Promise<Response> {
  const saving = { name: 'project', what: 'new project' } as const;
  return saved(c, saving, async (text) => {
    const maker = makerIn(c, services);
    const { project, change } = projectAdd(text);
    const recorded = await authored(c, services, change);
    return 'key' in project
      ? services.trackerProjects.pick(maker, project, recorded)
      : services.projects.add(maker, project, recorded);
  });
}

/** The records a person keeps: a payment's receipts and terms, the procurements, the projects and what they are called. */
function recordRoutes(app: Hono<Bound>): void {
  app.post('/api/payments/:id{[A-Za-z0-9._-]{1,64}}', (c) => savedPayment(c, servicesIn(c), c.req.param('id')));
  app.post('/api/projects/:id{[a-z0-9]+}', (c) => savedProject(c, servicesIn(c), c.req.param('id')));
  app.post('/api/projects', (c) => madeProject(c, servicesIn(c)));
  app.post('/api/costs', (c) => savedCost(c, servicesIn(c)));
}

/** The routes that write, and the rates; `services` are the copy's first workspace's. */
export function moneyRoutes(app: Hono<Bound>, services: Services): void {
  app.get('/api/settings', (c) => settingsRead(c, servicesIn(c)));
  app.put('/api/settings', (c) => settingsKept(c, servicesIn(c)));
  recordRoutes(app);
  app.get('/api/rates', (c) => rate(c, services));
  app.post('/api/errors', (c) => pageError(c, services));
}
