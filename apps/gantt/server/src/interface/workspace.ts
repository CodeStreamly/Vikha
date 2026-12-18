// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The copy's workspace over HTTP: `POST /api/workspace/delete` with `{"name": "<its name>"}` deletes it and all its
 * data for good, for its owner only, and ends the session, as signing out does; `GET /workspace/delete` is the page
 * where the owner does it, typing the name.
 *
 * @remarks
 * Only where sign-in is set up: the owner is the person the session names. An agent never deletes the workspace: MCP's
 * `delete_workspace` opens or gives this page. Answers: 204 deleted, 400 a malformed body, 401 no session (the
 * guard's), 403 not the owner, 422 the name is another or there is no workspace.
 */
import type { Hono } from 'hono';
import { z } from 'zod';
import { NotOwnerError } from '../domain/workspace.ts';
import type { Bound } from './answering.ts';
import { bodyAnswered } from './refusals.ts';
import { ownPage } from './pages.ts';
import type { Services, Site } from './services.ts';
import { signedInPerson, signedOut } from './signIn.ts';

/** The largest body taken: 1 KB. */
const LIMIT = 1024;

/** What a delete sends: the workspace's name, as the confirmation. */
const DELETE = z.object({ name: z.string().min(1).max(200) }).strict();

/** The page that holds the workspace's delete, in the page's folder. */
const DELETE_PAGE = { path: '/workspaceDelete.html', what: "workspace's delete page" };

/** `GET /workspace/delete` and `POST /api/workspace/delete`, where sign-in is set up. */
export function workspaceRoutes(app: Hono<Bound>, services: Services, site: Site): void {
  const { signIn, workspace } = services;
  if (signIn === null) return;
  app.get('/workspace/delete', (c) => ownPage(c, site, DELETE_PAGE));
  app.post('/api/workspace/delete', (c) =>
    bodyAnswered(c, { limit: LIMIT, forbidding: NotOwnerError }, async (text) => {
      const { name } = DELETE.parse(JSON.parse(text));
      await workspace.remove({ by: { email: signedInPerson(c).email }, name });
      return signedOut(c, signIn);
    }),
  );
}
