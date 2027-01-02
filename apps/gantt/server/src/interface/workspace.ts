// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The copy's workspace over HTTP: `POST /api/workspace/delete` with `{"name": "<its name>"}` deletes it and all its
 * data for good, for its owner only, and ends the session, as signing out does (a name entered by leaves the copy's
 * list with its last workspace, `EntryService.forget`); `GET /workspace/delete` is the page where the owner does it,
 * typing the name.
 *
 * @remarks
 * `GET /api/workspace` gives the workspace's settings as the copy runs on them, under `workspace` (null in an empty
 * copy), to one who may view the settings (`rights.ts`); the tokens never. `PUT /api/workspace` with
 * `{"workspace": {...}, "why": {"comment", "summary"}}` keeps the settings a save sets, logged with who and why, for
 * one who may edit them, and answers them as the copy now runs on them: 200, 400 a malformed body, 401 nobody signed in or
 * entered, 403 not allowed (the address is its owner's alone; one who does not see every project sets only the
 * automations of theirs and leaves the rest as it is shown), 409 `{"error", "field": "address"}` an address that is not
 * available, 422 no workspace, an address that may not be one, or a setting the copy's environment sets.
 *
 * `DELETE /api/workspace/example`, with no body, deletes the example the workspace started from (`example` in the
 * settings says whether it holds one): everything it brought, with the changes made to it, for good; what people added
 * themselves stays, and so does the workspace. For its owner only. It answers the settings after it: 200, 401 nobody
 * signed in or entered, 403 not the owner, 422 a workspace that holds none.
 *
 * `GET /api/workspace/problems` gives everyone in the workspace, whatever their rights, where problems go and nothing
 * else of the settings: `{"to": "github" | "link" | "email" | "off"}` with the chosen address (`link` or `email`).
 *
 * The owner is the person the session names, or on a copy without sign-in the one entered by name on its own machine.
 * An agent never deletes the workspace: MCP's `delete_workspace` opens or gives this page. With `"tell": "last"` beside
 * the name the answer says whether the copy holds no other workspace then. Answers: 200 `{"last": true | false}`
 * deleted, 204 deleted where `tell` was not sent, 400 a malformed body, 401 nobody signed in
 * or entered, 403 not the owner, 422 the name is another or there is no workspace. The 204 is for a page open from
 * before `tell`: it goes no sooner than two weeks after the release that brings `tell`.
 */
import { oneProject } from '@vikha/domain';
import type { Hono } from 'hono';
import { z } from 'zod';
import { knownAs } from '../domain/ownerAddresses.ts';
import { NotOwnerError } from '../domain/workspace.ts';
import { afterKept } from '../application/afterSave.ts';
import type { SignInService } from '../application/signIn.ts';
import { problemsIn, workspaceView } from '../application/workspaceView.ts';
import { MAX_ICON, PROBLEMS } from '../common/workspaceSettings.ts';
import { json, type Bound, type Ctx } from './answering.ts';
import { bare } from './cookies.ts';
import { answeredOrRefused, bodyAnswered } from './refusals.ts';
import { workspaceSave } from './workspaceBodies.ts';
import { ownPage } from './pages.ts';
import { askerIn, rightsIn } from './rights.ts';
import type { Services, Site } from './services.ts';
import { servicesIn } from './requestWorkspace.ts';
import { askingPerson, signedOut } from './signIn.ts';
import { forgottenLines } from './who.ts';

/** The largest body a delete takes: 1 KB. */
const LIMIT = 1024;

/** The largest body a save takes: the icon, and 64 KB with the AI's guide and the automations in it. */
const SAVE_LIMIT = MAX_ICON + 64 * 1024;

/** What a delete sends: the workspace's name, as the confirmation, and that it is to be told what the copy holds then. */
const DELETE = z.object({ name: z.string().min(1).max(200), tell: z.literal('last').optional() }).strict();

/** The page that holds the workspace's delete, in the page's folder. */
const DELETE_PAGE = { path: '/workspaceDelete.html', what: "workspace's delete page" };

/** Do this for one who deleted a workspace: it is gone by now, so a failure is reported and keeps nobody in. */
async function onceGone({ reporter }: Services, action: string, work: () => Promise<void>): Promise<void> {
  try {
    await work();
  } catch (error: unknown) {
    reporter.report(error, { action });
  }
}

/** The way out after the delete: the session ended, or the name forgotten. */
async function leaving(c: Ctx, services: Services): Promise<Response> {
  const { signIn } = services;
  if (signIn === null) return bare(c, { status: 204, cookies: forgottenLines(c) });
  const end: SignInService['end'] = (carried) =>
    onceGone(services, 'end the session of who deleted a workspace', () => signIn.end(carried));
  return signedOut(c, { end });
}

/** The way out with this told in it, its cookies as they are. */
function telling(left: Response, told: { readonly last: boolean }): Response {
  const headers = new Headers(left.headers);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  return new Response(JSON.stringify(told), { status: 200, headers });
}

/**
 * That there is no calendar of the team's, for a page open from before it was gone, which reads no settings without
 * these: they go no sooner than two weeks after the release that took the calendar away.
 */
const NO_CALENDAR = { calendar: '', teamCalendar: null, connectsCalendar: false };

/**
 * The workspace's settings as the copy runs on them, as the person may see them.
 *
 * @remarks
 * The tracker's `project` beside its `projects` is for a page open from before `projects`, which reads no settings
 * without it: it goes no sooner than two weeks after the release that brings `projects`. {@link NO_CALENDAR} stands by
 * the same rule.
 */
async function viewed(c: Ctx, services: Services): Promise<Response> {
  const view = await workspaceView(services.workspace, askerIn(c, services));
  if (view === null) return json(c, 200, { workspace: null });
  const tracker = { ...view.tracker, project: oneProject(view.tracker.projects) };
  return json(c, 200, { workspace: { ...view, ...NO_CALENDAR, tracker } });
}

/**
 * `PUT /api/workspace`: the save kept as the person's, answered with the settings after it.
 *
 * @knownIssue scope - the save takes no version: one sent after a colleague's change replaces it, and by one limited to
 * some projects it is refused as a change of theirs (#428)
 */
function saved(c: Ctx, services: Services): Promise<Response> {
  return bodyAnswered(c, { limit: SAVE_LIMIT, forbidding: NotOwnerError }, async (text) => {
    const person = askingPerson(c, services);
    if (person === null) return json(c, 401, { error: 'Enter first' });
    const [change, why] = workspaceSave(text);
    await services.workspace.change(change, { by: person.email.toLowerCase(), ...why }, rightsIn(c));
    return afterKept(() => viewed(c, services));
  });
}

/** `DELETE /api/workspace/example`: the example deleted by the workspace's owner, answered with the settings after it. */
function exampleDeleted(c: Ctx, services: Services): Promise<Response> {
  return answeredOrRefused(c, NotOwnerError, async () => {
    const person = askingPerson(c, services);
    if (person === null) return json(c, 401, { error: 'Enter first' });
    await services.workspace.clearExample(person.email);
    return afterKept(() => viewed(c, services));
  });
}

/** The workspace the request is served from deleted by its owner, who names it, and the person let out. */
async function deleted(c: Ctx, services: Services, text: string): Promise<Response> {
  const person = askingPerson(c, services);
  if (person === null) return json(c, 401, { error: 'Enter first' });
  const { name, tell } = DELETE.parse(JSON.parse(text));
  const owner = knownAs(services.workspace.held()?.settings ?? {}, person.email);
  const isLast = await services.workspace.remove({ by: { email: person.email }, name });
  await onceGone(services, 'forget who deleted a workspace', () => services.entry.forget(owner));
  const left = await leaving(c, services);
  return tell === undefined ? left : telling(left, { last: isLast });
}

/** The settings read and saved, where problems go, the example deleted, and the workspace's delete with its page. */
export function workspaceRoutes(app: Hono<Bound>, site: Site): void {
  app.get('/workspace/delete', (c) => ownPage(c, site, DELETE_PAGE));
  app.get('/api/workspace', (c) => viewed(c, servicesIn(c)));
  app.get('/api/workspace/problems', (c) => json(c, 200, PROBLEMS.parse(problemsIn(servicesIn(c).workspace))));
  app.put('/api/workspace', (c) => saved(c, servicesIn(c)));
  app.delete('/api/workspace/example', (c) => exampleDeleted(c, servicesIn(c)));
  app.post('/api/workspace/delete', (c) =>
    bodyAnswered(c, { limit: LIMIT, forbidding: NotOwnerError }, (text) => deleted(c, servicesIn(c), text)),
  );
}
