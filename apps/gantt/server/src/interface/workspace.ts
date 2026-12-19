// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The copy's workspace over HTTP: `POST /api/workspace/delete` with `{"name": "<its name>"}` deletes it and all its
 * data for good, for its owner only, and ends the session, as signing out does; `GET /workspace/delete` is the page
 * where the owner does it, typing the name.
 *
 * @remarks
 * `GET /api/workspace` gives the workspace's settings as the copy runs on them, under `workspace` (null in an empty
 * copy), to one who may view the settings (`rights.ts`); the tokens never. `PUT /api/workspace` with
 * `{"workspace": {...}, "why": {"comment", "summary"}}` keeps the settings a save sets, logged with who and why, for
 * one who may edit them, and answers them as the copy now runs on them: 200, 400 a malformed body, 401 nobody signed
 * in or entered, 403 not allowed, 422 no workspace or a setting the copy's environment sets.
 *
 * The owner is the person the session names, or on a copy without sign-in the one entered by name on its own machine.
 * An agent never deletes the workspace: MCP's `delete_workspace` opens or gives this page. Answers: 204 deleted, 400 a
 * malformed body, 401 nobody signed in or entered, 403 not the owner, 422 the name is another or there is no
 * workspace.
 */
import type { Hono } from 'hono';
import { z } from 'zod';
import { NotOwnerError } from '../domain/workspace.ts';
import type { SignInService } from '../application/signIn.ts';
import { workspaceView } from '../application/workspaceView.ts';
import type { SignedIn } from '../application/signInPorts.ts';
import { json, type Bound, type Ctx } from './answering.ts';
import { bare } from './cookies.ts';
import { bodyAnswered } from './refusals.ts';
import { workspaceSave } from './workspaceBodies.ts';
import { ownPage } from './pages.ts';
import { accessIn } from './rights.ts';
import type { Services, Site } from './services.ts';
import { signedInPerson, signedOut } from './signIn.ts';
import { FORGOTTEN, namedSignedIn } from './who.ts';

/** The largest body a delete takes: 1 KB. */
const LIMIT = 1024;

/** The largest body a save takes: 64 KB, the AI's guide and the automations in it. */
const SAVE_LIMIT = 64 * 1024;

/** What a delete sends: the workspace's name, as the confirmation. */
const DELETE = z.object({ name: z.string().min(1).max(200) }).strict();

/** The page that holds the workspace's delete, in the page's folder. */
const DELETE_PAGE = { path: '/workspaceDelete.html', what: "workspace's delete page" };

/** The owner asking: the person the session names, or on a copy without sign-in the one entered by name. */
async function asking(c: Ctx, services: Services): Promise<SignedIn | null> {
  return services.signIn === null ? namedSignedIn(c, services.entry) : signedInPerson(c);
}

/** The way out after the delete: the session ended, or the name forgotten. */
async function leaving(c: Ctx, signIn: SignInService | null): Promise<Response> {
  return signIn === null ? bare(c, { status: 204, cookies: [FORGOTTEN] }) : signedOut(c, signIn);
}

/** The workspace's settings as the copy runs on them, as the person may see them. */
async function viewed(c: Ctx, services: Services): Promise<Response> {
  return json(c, 200, { workspace: await workspaceView(services.workspace, accessIn(c, services)) });
}

/** `PUT /api/workspace`: the save kept as the person's, answered with the settings after it. */
function saved(c: Ctx, services: Services): Promise<Response> {
  return bodyAnswered(c, { limit: SAVE_LIMIT, forbidding: NotOwnerError }, async (text) => {
    const person = await asking(c, services);
    if (person === null) return json(c, 401, { error: 'Enter first' });
    const [change, why] = workspaceSave(text);
    await services.workspace.change(change, { by: person.email.toLowerCase(), ...why });
    return viewed(c, services);
  });
}

/** `GET` and `PUT /api/workspace`, `GET /workspace/delete` and `POST /api/workspace/delete`. */
export function workspaceRoutes(app: Hono<Bound>, services: Services, site: Site): void {
  app.get('/workspace/delete', (c) => ownPage(c, site, DELETE_PAGE));
  app.get('/api/workspace', (c) => viewed(c, services));
  app.put('/api/workspace', (c) => saved(c, services));
  app.post('/api/workspace/delete', (c) =>
    bodyAnswered(c, { limit: LIMIT, forbidding: NotOwnerError }, async (text) => {
      const person = await asking(c, services);
      if (person === null) return json(c, 401, { error: 'Enter first' });
      const { name } = DELETE.parse(JSON.parse(text));
      await services.workspace.remove({ by: { email: person.email }, name });
      return leaving(c, services.signIn);
    }),
  );
}
