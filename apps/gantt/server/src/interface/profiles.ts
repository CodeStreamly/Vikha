// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What a person is known by in the workspace, over HTTP: `PUT /api/profile` with `{"person": "<id>" | null}` and a
 * `name`, a `picture` or both keeps their own (#393, #434); `GET /api/people/<id>/picture` gives the photo a person put in.
 *
 * @remarks
 * The picture is a PNG, JPEG or WebP of at most 1 MB as its `data:` address, null for none, `account` for the account's
 * again. Its address on the plan carries its version, so a browser keeps it; asked for without one it is not kept.
 * Answers: 200, 400 a malformed body, 401 nobody entered, 403 another's profile, 404 no such photo, 422 no workspace.
 *
 * @security a photo - sent as the type its bytes were checked for, never guessed, to one who sees the person
 */
import type { Hono } from 'hono';
import type { Asker } from '../application/author.ts';
import { changeProfile, NotThemselvesError, pictureSeen } from '../application/profiles.ts';
import { json, sent, type Bound, type Ctx } from './answering.ts';
import { profileSave, PROFILE_LIMIT } from './profileBodies.ts';
import { bodyAnswered } from './refusals.ts';
import { servicesIn } from './requestWorkspace.ts';
import { askerIn } from './rights.ts';

/** How long a browser keeps a photo, since another photo has another address: a year. */
const KEPT = 'private, max-age=31536000, immutable';

/** Whether the asker's address is known. */
function isKnown(asker: Asker): asker is Asker & { readonly email: string } {
  return asker.email !== null;
}

/** The person's own name or photo kept as the body says. */
function kept(c: Ctx): Response | Promise<Response> {
  const services = servicesIn(c);
  const asker = askerIn(c, services);
  if (!isKnown(asker)) return json(c, 401, { error: 'Enter first' });
  return bodyAnswered(c, { limit: PROFILE_LIMIT, forbidding: NotThemselvesError }, async (text) => {
    await changeProfile({ copy: services.workspace, profiles: services.profiles }, asker, profileSave(text));
    return json(c, 200, { kept: true });
  });
}

/** The photo of the person the path names, as it is now; none for a version it no longer is. */
async function picture(c: Ctx, person: string): Promise<Response> {
  const services = servicesIn(c);
  const sources = { copy: services.workspace, profiles: services.profiles, plans: services.plan };
  const found = await pictureSeen(sources, askerIn(c, services), person);
  const version = c.req.query('v');
  if (found === null || (version !== undefined && version !== found.version))
    return json(c, 404, { error: 'Not Found' });
  const answer = sent(c, 200, { body: found.bytes, type: found.type });
  answer.headers.set('X-Content-Type-Options', 'nosniff');
  if (version !== undefined) answer.headers.set('Cache-Control', KEPT);
  return answer;
}

/** The routes of the names and photos people chose. */
export function profileRoutes(app: Hono<Bound>): void {
  app.put('/api/profile', (c) => kept(c));
  app.get('/api/people/:person/picture', (c) => picture(c, c.req.param('person')));
}
