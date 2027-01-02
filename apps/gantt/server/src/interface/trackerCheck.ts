// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The check of a tracker's connection over HTTP (#410), before it is saved.
 *
 * @remarks
 * `POST /api/workspace/tracker` with `{"site", "email", "token"}`, the token null for the one kept, answers
 * `{"who", "projects": [{"key", "name"}]}`: whose account it is and the projects it may see, by name. Nothing is kept.
 *
 * For one who may edit the settings (`rights.ts`): 200, 400 a malformed body, 401 nobody signed in or entered, 403 a
 * person who does not see every project, 422 a refusal in plain words: something missing, the token kept asked at
 * another address or for another account, a setting the copy's environment sets, or a tracker that does not answer as
 * one.
 *
 * `GET /api/tracker/projects` answers `{"account", "projects": [{"key", "name", "taken", "project"}]}`, every project of
 * the tracker connected as one is picked for a new project (#729): `project`, the name of the one that has it, only to
 * who sees that one. For who may make projects: 200, 403 anybody else, 409 with `reason` `not-connected` where no
 * tracker is connected, 422 a tracker that does not answer, in plain words.
 *
 * @security a tracker's account and its projects - checked only by one signed in or entered, as far as their rights go,
 * and listed only to one who makes projects
 */
import type { TrackerAsked } from '@vikha/domain';
import type { Hono } from 'hono';
import { z } from 'zod';
import { NotConnectedError } from '../application/ports.ts';
import { NamingRefusedError } from '../domain/naming.ts';
import { json, type Bound, type Ctx } from './answering.ts';
import { answeredOrRefused, bodyAnswered } from './refusals.ts';
import { refusedWith } from './refusedWith.ts';
import { servicesIn } from './requestWorkspace.ts';
import { askerAgain, makerAgain, makerIn, rightsIn } from './rights.ts';
import type { Services } from './services.ts';
import { askingPerson } from './signIn.ts';
import { SITE, TEXT, TOKEN } from './workspaceBodies.ts';

/** The largest body a check takes: 8 KB. */
const LIMIT = 8 * 1024;

/** The account a check asks about. */
const ASKED: z.ZodType<TrackerAsked> = z.object({ site: SITE, email: TEXT, token: TOKEN }).strict();

/** `POST /api/workspace/tracker`: whose account it is, and the projects it may see. */
async function checked(c: Ctx, services: Services, text: string): Promise<Response> {
  if (askingPerson(c, services) === null) return json(c, 401, { error: 'Enter first' });
  const asked = ASKED.parse(JSON.parse(text));
  return json(c, 200, await services.tracker.check(rightsIn(c), asked, () => askerAgain(c, services)));
}

/** `GET /api/tracker/projects`: the projects of the tracker connected, each taken or not. */
async function listed(c: Ctx, services: Services): Promise<Response> {
  makerIn(c, services);
  try {
    return json(c, 200, await services.trackerProjects.list(() => makerAgain(c, services)));
  } catch (error: unknown) {
    if (!(error instanceof NotConnectedError)) throw error;
    return json(c, 409, { error: error.message, ...refusedWith(error) });
  }
}

/** The check of a tracker's connection, and the projects to pick from. */
export function trackerRoutes(app: Hono<Bound>): void {
  app.post('/api/workspace/tracker', (c) =>
    bodyAnswered(c, { limit: LIMIT, forbidding: null }, (text) => checked(c, servicesIn(c), text)),
  );
  app.get('/api/tracker/projects', (c) => answeredOrRefused(c, NamingRefusedError, () => listed(c, servicesIn(c))));
}
