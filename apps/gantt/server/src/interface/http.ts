// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The chart's local HTTP server: the page, the plan, the settings, money received, procurements, NBU rates and the
 * page's error reports.
 *
 * @remarks
 * Errors: what the caller can fix (a malformed body, a refused change, nothing there, a foreign host) is a 4xx with
 * `{"error": "<readable>"}`; Jira or the source of the rates failing is a 502 with a readable message, reported; a database that is
 * away for a moment is a 503 that says to try again, reported; anything else is reported and answered 500
 * `{"error": ..., "code": "<request id>"}`. No body holds a stack trace; none is a 200 with an error inside. The plan
 * holds the PM's money: it is served on this machine only.
 */
import { readFileSync } from 'node:fs';
import { Hono } from 'hono';
import { etag, RETAINED_304_HEADERS } from 'hono/etag';
import { NoLongerInError } from '../application/author.ts';
import { planSources, refreshPlan, wholePlan } from '../application/planReading.ts';
import { NotConnectedError } from '../application/ports.ts';
import { answering, failed, json, pathOf, sent, type Ctx, type Bound } from './answering.ts';
import { firstLine } from './bodies.ts';
import { agentKeyRoutes } from './agentKeys.ts';
import { backupRoutes } from './backups.ts';
import { changeRoutes } from './changes.ts';
import { connectionRoutes } from './connections.ts';
import { consentRoutes } from './consent.ts';
import { exportRoutes } from './exports.ts';
import { invitationRoutes, joiningRoutes } from './invitations.ts';
import { makingGuard } from './makingWorkspaces.ts';
import { mcpRoutes } from './mcp.ts';
import { cardRoutes } from './cards.ts';
import { decisionRoutes } from './decisions.ts';
import { moneyRoutes } from './money.ts';
import { paymentRoutes } from './paymentRoutes.ts';
import { oauthRoutes } from './oauth.ts';
import { openInvitationRoutes } from './openInvitations.ts';
import { profileRoutes } from './profiles.ts';
import { timeOffRoutes } from './timeOff.ts';
import { behindLock } from './lock.ts';
import type { Services, Site } from './services.ts';
import { matchRoutes } from './match.ts';
import { memberRoutes } from './members.ts';
import { askerAgain, askerIn, rightsRoutes } from './rights.ts';
import { CopyHosts } from '../domain/copyHosts.ts';
import { signInRoutes } from './signIn.ts';
import { signInSetupRoutes } from './signInSetup.ts';
import { signInTrialRoutes } from './signInTrial.ts';
import { switcherRoutes } from './switcher.ts';
import { pageText } from './pages.ts';
import { placeRoutes } from './places.ts';
import { contentType, staticFile, taskPage } from './static.ts';
import { updateRoutes } from './updates.ts';
import { calendarRoutes } from './teamCalendar.ts';
import { trackerRoutes } from './trackerCheck.ts';
import { taskRoutes } from './tasks.ts';
import { projectRoutes } from './projects.ts';
import { roleRoutes } from './roles.ts';
import { workRoutes } from './work.ts';
import { workspaceRoutes } from './workspace.ts';
import { localCopy } from './hosts.ts';
import { oneWorkspace, requestWorkspaceRoutes, servicesIn } from './requestWorkspace.ts';

/** The answer to what nobody expected. */
const UNEXPECTED = 'Something went wrong on the server';

/** The answer to an error no route answers: one let in no more once a wait was over is told so, any other is reported. */
function unanswered(c: Ctx, services: Services, error: Error): Response {
  if (error instanceof NoLongerInError) return json(c, 403, { error: error.message });
  return failed(c, services, { error, status: 500, message: UNEXPECTED });
}

/** The plan, the settings, the version, and the page's files. */
function planRoutes(app: Hono<Bound>, services: Services): void {
  app.get('/health', async (c) => {
    const health = {
      status: 'ok',
      version: services.version,
      build: services.build,
      jiraAsOf: await services.plan.pulledAt(),
    };
    return json(c, 200, health);
  });
  app.get('/api/plan', async (c) => {
    const held = servicesIn(c);
    return json(c, 200, await wholePlan(planSources(held), askerIn(c, held)));
  });
  app.post('/api/refresh', async (c) => {
    try {
      return json(c, 200, await refreshPlan(planSources(servicesIn(c)), () => askerAgain(c, services)));
    } catch (error: unknown) {
      if (error instanceof NoLongerInError) return json(c, 403, { error: error.message });
      if (error instanceof NotConnectedError) return json(c, 409, { error: error.message, reason: 'not-connected' });
      return failed(c, services, { error, status: 502, message: `The refresh failed: ${firstLine(error)}` });
    }
  });
}

/** What an address that names no file of the page is answered: a task's key leads to the task, another is not there. */
function noFile(c: Ctx): Response {
  const task = taskPage(pathOf(c));
  if (task === null) return json(c, 404, { error: 'Not Found' });
  c.header('Cache-Control', 'no-store');
  return c.redirect(task, 302);
}

/** Marks an answer by its content, and sends only «not changed» to a browser that holds that content already. */
const marked = etag({ weak: true, retainedHeaders: [...RETAINED_304_HEADERS, 'X-Request-Id'] });

/**
 * The page's files under the site's folder: a page is never kept, any other file is kept by the person's own browser,
 * which asks at each use whether it is still the same, so a reload after an upgrade runs the new version.
 */
function staticRoutes(app: Hono<Bound>, site: Site): void {
  app.get('*', marked, (c) => {
    const target = staticFile(site.static, pathOf(c));
    if (target === null) return noFile(c);
    const type = contentType(target);
    if (type.startsWith('text/html')) return sent(c, 200, { body: pageText(c, target), type });
    const file = sent(c, 200, { body: readFileSync(target), type });
    file.headers.set('Cache-Control', 'private, no-cache');
    return file;
  });
}

/**
 * The server's routes over the copy's first workspace's services and this site, each request served from its own
 * workspace (one only, unless the copy's workspaces are given).
 */
export function makeApp(services: Services, site: Site, served = oneWorkspace(services)): Hono<Bound> {
  const app = new Hono<Bound>();
  const listed = new Set(['127.0.0.1', 'localhost', ...site.hosts]);
  const hosts = new CopyHosts(listed);
  app.use(answering(hosts));
  app.use(behindLock(site.lock ?? null, hosts));
  app.use(localCopy(listed));
  placeRoutes(app, hosts, served);
  signInRoutes(app, services, served);
  joiningRoutes(app, served, site);
  openInvitationRoutes(app, services, served);
  requestWorkspaceRoutes(app, served);
  makingGuard(app, served);
  switcherRoutes(app, services, served);
  agentKeyRoutes(app, served);
  const reads = [rightsRoutes, memberRoutes, invitationRoutes, matchRoutes, planRoutes, changeRoutes, exportRoutes];
  const own = [paymentRoutes, decisionRoutes, timeOffRoutes, cardRoutes, profileRoutes];
  const routes = [...reads, moneyRoutes, ...own, updateRoutes, backupRoutes, signInSetupRoutes, signInTrialRoutes];
  routes.forEach((add) => {
    add(app, services);
  });
  connectionRoutes(app, served, hosts);
  oauthRoutes(app, served);
  consentRoutes(app, served, site);
  workspaceRoutes(app, site);
  calendarRoutes(app, served, site);
  trackerRoutes(app);
  workRoutes(app);
  projectRoutes(app);
  roleRoutes(app);
  taskRoutes(app);
  mcpRoutes(app, served);
  staticRoutes(app, site);
  app.notFound((c: Ctx) => json(c, 404, { error: 'Not Found' }));
  app.onError((error, c: Ctx) => unanswered(c, services, error));
  return app;
}
