// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Acme's copy for the cross-workspace test: wired by its composition root over a throwaway database, entered on its
 * own machine by name with sign-in set up, its routes answered as its server answers them, every answer kept.
 *
 * @remarks
 * The sign-in server is never asked: no request carries its session, the person enters by name. The NBU's rates the
 * receipts need are in the copy's cache, so no answer waits on the network.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { decimal } from '@vikha/domain';
import type { Hono } from 'hono';
import type { Kysely } from 'kysely';
import { DbCosts } from '../../src/infrastructure/database/costs.ts';
import { DbMembers } from '../../src/infrastructure/database/members.ts';
import { DbPayments } from '../../src/infrastructure/database/payments.ts';
import { DbProjects } from '../../src/infrastructure/database/projects.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { DbRates } from '../../src/infrastructure/database/rates.ts';
import { workspaceStores } from '../../src/infrastructure/database/stores.ts';
import { keyDigest } from '../../src/interface/agentKey.ts';
import type { Bound } from '../../src/interface/answering.ts';
import { makeApp } from '../../src/interface/http.ts';
import type { Services } from '../../src/interface/services.ts';
import { wire } from '../../src/wiring.ts';
import { makeKeySet } from '../agentKeys.ts';
import { EventReader } from '../changing.ts';
import { CONSENT_HTML } from '../authorizing.ts';
import { folder, KeptReports } from '../serving.ts';
import { SERVER } from '../sharedCopy.ts';
import { cookieHeader, cookiesSet } from '../signingIn.ts';
import { makeDayRates } from '../rates.ts';
import { FIXTURES, importedDoc, rawItems } from '../support.ts';
import { JiraCache } from '../../src/infrastructure/atlassian/cache.ts';
import assert from 'node:assert/strict';

/** Acme's own agent key. */
export const ACME_KEY = 'acme-key';

/** The copy's environment: its team file and database, and sign-in set up at a server nobody asks. */
function makeCopyEnv(root: string, url: string): Record<string, string> {
  return {
    ...{ TEAM_FILE: `${FIXTURES}config.toml`, CACHE_DIR: join(root, 'data'), STATIC_DIR: root, DATABASE_URL: url },
    ...{ VIKHA_SIGN_IN_URL: 'http://signin.localhost/auth/v1', VIKHA_SIGN_IN_KEY: 'public-key' },
    VIKHA_SIGN_IN_WAYS: 'google',
  };
}

/** The page's folder: the page, the consent window, the workspace's delete page, and Acme's tasks in the tracker's cache. */
function pageFolder(): string {
  const root = folder();
  mkdirSync(join(root, 'data'), { recursive: true });
  const tasks = new JiraCache(join(root, 'data', 'jira'));
  for (const raw of rawItems()) tasks.save(raw);
  tasks.writeState({ asOf: '2026-12-03T19:40', updated: {} });
  writeFileSync(join(root, 'index.html'), '<p>page</p>');
  writeFileSync(join(root, 'consent.html'), CONSENT_HTML);
  writeFileSync(join(root, 'workspaceDelete.html'), '<p>delete</p>');
  writeFileSync(join(root, 'calendarBack.html'), '<p>back</p>');
  return root;
}

/** The routes an app registers, as `METHOD path`, without the middleware every request passes. */
function routesOf(app: Hono<Bound>): string[] {
  return app.routes.filter((r) => !(r.method === 'ALL' && r.path === '/*')).map((r) => `${r.method} ${r.path}`);
}

/** The copy wired: its services, its database, its app, the same copy on a server, the routes with sign-in and without. */
export interface WiredCopy {
  readonly services: Services;
  readonly db: Kysely<Database>;
  readonly app: Hono<Bound>;
  /** The copy as it answers on a server: under a public name too. */
  readonly online: Hono<Bound>;
  readonly routes: readonly string[];
}

/** The copy over the database at this URL, its workspace made from its team file as a first start makes it. */
export async function wiredCopy(url: string): Promise<WiredCopy> {
  const root = pageFolder();
  const { services, served, db } = await wire(makeCopyEnv(root, url), new KeptReports());
  const site = { static: root, hosts: new Set<string>() };
  const app = makeApp(services, site, served);
  const online = makeApp(services, { ...site, hosts: new Set([SERVER]) }, served);
  const local = makeApp({ ...services, signIn: null }, site);
  const routes = [...new Set([...routesOf(app), ...routesOf(local)])].sort();
  return { services, db, app, online, routes };
}

/**
 * Acme's payments from the fixtures' file, its agent key, and the NBU's rates of 2 and 3 Dec 2026 in the cache.
 *
 * @remarks
 * The rates are the copy's, not a workspace's: the cache is shared by every workspace.
 */
export async function seedAcme(db: Kysely<Database>, id: string): Promise<void> {
  await new DbPayments(db, scopeFor(id)).load(importedDoc(), '2026-12-01T10:00');
  await workspaceStores(db, scopeFor(id)).agentKeys.add(keyDigest(ACME_KEY), makeKeySet());
  const rates = new DbRates(db);
  await Promise.all(['2026-12-02', '2026-12-03'].map((day) => rates.keep(day, makeDayRates(day))));
}

/** What Acme holds after the calls: the first payment's receipts, its procurements, its settings, its people and its projects. */
export async function acmeHeld(db: Kysely<Database>, id: string): Promise<Record<string, unknown>> {
  const payment = await new DbPayments(db, scopeFor(id)).get('PL-1');
  const settings = await workspaceStores(db, scopeFor(id)).settings.read();
  return {
    received: (payment?.received ?? []).map((receipt) => decimal(receipt.amount)).sort(),
    costs: await new DbCosts(db, scopeFor(id)).ids(),
    settings: settings?.settings ?? null,
    projects: (await new DbProjects(db, scopeFor(id)).all()).map((project) => project.name),
    members: (await new DbMembers(db, assert.fail).kept(id)).map((member) => member.email),
  };
}

/** One answer the copy gave: the route it reached, what it was called, its status and its body. */
export interface Called {
  readonly route: string;
  readonly label: string;
  readonly status: number;
  readonly body: string;
}

/** The routes whose cookies the browser keeps. */
const KEEPING: ReadonlySet<string> = new Set(['POST /api/who', 'POST /api/invitations/read']);

/** A browser on the copy's own machine: it keeps the cookies of the person who entered by name and of the invitation opened, and every answer. */
export class AcmeBrowser {
  readonly answers: Called[] = [];
  readonly #cookies: string[] = [];
  readonly #app: Hono<Bound>;

  /** A browser on this app. */
  constructor(app: Hono<Bound>) {
    this.#app = app;
  }

  /** Send the request to the route with the person's cookie, keep the answer under the label (the route's unless given), give its body. */
  async send(route: string, request: Request, label = route): Promise<string> {
    const answer = await this.#asked(request);
    const body = await answer.text();
    this.answers.push({ route, label, status: answer.status, body });
    if (KEEPING.has(route)) this.#cookies.push(...cookiesSet(answer.headers.get('set-cookie') ?? ''));
    return body;
  }

  /** Follow the stream of this route up to its first event, keep that as its answer, and leave. */
  async follow(route: string, request: Request): Promise<void> {
    const answer = await this.#asked(request);
    const events = new EventReader(answer);
    const body = JSON.stringify(await events.next());
    await events.leave();
    this.answers.push({ route, label: route, status: answer.status, body });
  }

  /** The app's answer to the request with the person's cookie. */
  async #asked(request: Request): Promise<Response> {
    const headers = new Headers(request.headers);
    const kept = cookieHeader(this.#cookies);
    if (kept !== '') headers.set('Cookie', kept);
    return this.#app.fetch(new Request(request, { headers }));
  }
}
