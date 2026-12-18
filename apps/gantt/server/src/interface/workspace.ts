// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The copy's workspace over HTTP: `POST /api/workspace/delete` with `{"name": "<its name>"}` deletes it and all its
 * data for good, for its owner only, and ends the session, as signing out does.
 *
 * @remarks
 * Only where sign-in is set up: the owner is the person the session names. The page draws no control for it yet
 * (the design system has none); a person reaches it through an agent acting for them, or the agent through MCP's
 * `delete_workspace`. Answers: 204 deleted, 400 a malformed body, 401 no session (the guard's), 403 not the owner, 422 the name
 * is another or there is no workspace.
 */
import type { Hono } from 'hono';
import { z } from 'zod';
import { RefusedError } from '../domain/recording.ts';
import { NotOwnerError } from '../domain/workspace.ts';
import { json, withBody, type Bound, type Ctx } from './answering.ts';
import { firstLine, isMalformed } from './bodies.ts';
import type { Services } from './services.ts';
import { signedInPerson, signedOut } from './signIn.ts';

/** The largest body taken: 1 KB. */
const LIMIT = 1024;

/** What a delete sends: the workspace's name, as the confirmation. */
const DELETE = z.object({ name: z.string().min(1).max(200) }).strict();

/** The answer to a delete refused: why, with the status its kind takes. */
function refusal(c: Ctx, error: unknown): Response | null {
  if (isMalformed(error)) return json(c, 400, { error: firstLine(error) });
  if (error instanceof NotOwnerError) return json(c, 403, { error: error.message });
  if (error instanceof RefusedError) return json(c, 422, { error: error.message });
  return null;
}

/** `POST /api/workspace/delete`, where sign-in is set up. */
export function workspaceRoutes(app: Hono<Bound>, services: Services): void {
  const { signIn, workspace } = services;
  if (signIn === null) return;
  app.post('/api/workspace/delete', (c) =>
    withBody(c, LIMIT, async (text) => {
      const person = signedInPerson(c);
      try {
        const { name } = DELETE.parse(JSON.parse(text));
        await workspace.remove({ by: { email: person.email }, name });
      } catch (error: unknown) {
        const refused = refusal(c, error);
        if (refused === null) throw error;
        return refused;
      }
      return signedOut(c, signIn);
    }),
  );
}
