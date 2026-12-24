// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Connecting the team's calendar over HTTP (#427), in a window of the page's where the person chooses an account.
 *
 * @remarks
 * `POST /api/workspace/calendar` begins and answers `{"url"}`, where the window goes; the account's answer comes to
 * `GET /auth/calendar`, which keeps what it gave for that person and shows a page that closes the window;
 * `GET /api/workspace/calendar` then gives the page `{"account", "calendars": [{"id", "name", "right", "events"}]}`.
 * Nothing is connected until the person saves the settings with the one they chose (`PUT /api/workspace`).
 *
 * For one who may edit the settings (`rights.ts`). Beginning: 200, 401 nobody signed in or entered, 403 a person who
 * does not see every project, 409 a copy with no sign-in client of its own, or one whose environment sets the calendar.
 * Reading: 200, 401, 404 nothing was given, or it waited too long, 422 `{"error", "why"}` the account gave nothing:
 * `cancelled`, `notAllowed`, `noCalendars` or `failed`. The provider answers at the one registered address, which sends
 * its answer on here (`startAndBack.ts`).
 *
 * @security `/auth/calendar`, open to anyone - an answer is taken only in the browser that began it, by the state its
 *   cookie keeps, so nobody can hand another person the calendars of an account of their own; the account's key is in
 *   no answer
 */
import type { Hono } from 'hono';
import { CALENDAR_BACK } from '../domain/copyAddress.ts';
import { WAITS } from '../application/signInReturns.ts';
import { json, siteOrigin, type Bound, type Ctx } from './answering.ts';
import { cookie, cookieOf } from './cookies.ts';
import { ownPage } from './pages.ts';
import { answeredOrRefused } from './refusals.ts';
import { servicesIn } from './requestWorkspace.ts';
import { accessIn } from './rights.ts';
import type { ServedWorkspaces, Services, Site } from './services.ts';
import { askingPerson } from './signIn.ts';

/** The cookie that keeps the state of a connecting begun, sent back only to `/auth`. */
const NAME = 'vikha_calendar';

/** The page that closes the window the account was chosen in, in the page's folder. */
const PAGE = { path: '/calendarBack.html', what: 'page a calendar is connected through' };

/** The state as its cookie keeps it. */
function keptAs(state: string): string {
  return Buffer.from(state).toString('base64url');
}

/** The Set-Cookie line that keeps this state, or drops the one kept. */
function stateLine(state: string | null): string {
  const value = state === null ? '' : keptAs(state);
  return cookie(NAME, value, { path: '/auth', seconds: state === null ? 0 : WAITS });
}

/** The answer with this cookie set too. */
function withCookie(answer: Response, line: string): Response {
  answer.headers.append('Set-Cookie', line);
  return answer;
}

/**
 * `POST /api/workspace/calendar`: where the browser goes, the state kept in its cookie.
 *
 * @throws OutOfReachError when the person does not see every project.
 */
function begun(c: Ctx, services: Services): Response {
  const person = askingPerson(c, services);
  if (person === null) return json(c, 401, { error: 'Enter first' });
  const beginner = { email: person.email, projects: accessIn(c, services).projects };
  const began = services.calendar.begin(beginner, `${siteOrigin(c)}${CALENDAR_BACK}`);
  if (began === null)
    return json(c, 409, { error: 'This copy connects no calendar: it has no sign-in client of its own' });
  return withCookie(json(c, 200, { url: began.url }), stateLine(began.state));
}

/** `GET /api/workspace/calendar`: the calendars the account offers, or why none. */
async function offered(c: Ctx, services: Services): Promise<Response> {
  const person = askingPerson(c, services);
  if (person === null) return json(c, 401, { error: 'Enter first' });
  const found = await services.calendar.offered(person.email);
  if (found === null) return json(c, 404, { error: 'No calendar is being connected; start again' });
  return found.ok ? json(c, 200, found.offered) : json(c, 422, { error: found.reason, why: found.why });
}

/** `GET /auth/calendar`: the account's answer taken when this browser began it, and the page that closes the window. */
async function cameBack(c: Ctx, services: Services, site: Site): Promise<Response> {
  const state = c.req.query('state');
  if (state !== undefined && cookieOf(c, NAME) === keptAs(state)) {
    await services.calendar.finish(state, { code: c.req.query('code'), error: c.req.query('error') });
  }
  return withCookie(ownPage(c, site, PAGE), stateLine(null));
}

/** Connecting the team's calendar: begun, answered by the account, offered. */
export function calendarRoutes(app: Hono<Bound>, served: ServedWorkspaces, site: Site): void {
  app.post('/api/workspace/calendar', (c) =>
    answeredOrRefused(c, null, () => Promise.resolve(begun(c, servicesIn(c)))),
  );
  app.get('/api/workspace/calendar', (c) => offered(c, servicesIn(c)));
  app.get(CALENDAR_BACK, (c) => cameBack(c, served.first(), site));
}
