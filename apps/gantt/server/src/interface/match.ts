// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Who the person who entered is among the tracker's people, over HTTP (#274): `GET /api/match` offers the tracker's
 * people under `match` (null when the copy pulls no tracker), `PUT /api/match` with `{"person": "<id>" | null}` keeps
 * the match and answers the offer after it.
 *
 * @remarks
 * Only the person who entered by name says it, the copy's owner on its own machine; a person signed in with another
 * way is matched by the team's records. A match proves nothing and opens nothing. Answers: 200, 400 a malformed body,
 * 401 nobody entered, 403 signed in another way, 422 no tracker, or a person it does not bring.
 */
import type { Hono } from 'hono';
import { NAME_WAY } from '../application/entry.ts';
import type { SignedIn } from '../application/signInPorts.ts';
import { NotOwnerError } from '../domain/workspace.ts';
import { json, type Bound, type Ctx } from './answering.ts';
import { trackerMatchAsked } from './bodies.ts';
import { bodyAnswered } from './refusals.ts';
import type { Services } from './services.ts';
import { servicesIn } from './requestWorkspace.ts';
import { askingPerson } from './signIn.ts';

/** The largest body a match takes: 1 KB. */
const LIMIT = 1024;

/** The answer to a person signed in another way than by name. */
const SIGNED_IN = 'Who you are in the tracker is said by the person who entered this copy by name';

/** The person who entered by name, or the answer refusing the request. */
async function enteredByName(c: Ctx, services: Services): Promise<SignedIn | Response> {
  const person = await askingPerson(c, services);
  if (person === null) return json(c, 401, { error: 'Enter first' });
  return person.ways.includes(NAME_WAY) ? person : json(c, 403, { error: SIGNED_IN });
}

/** `GET` and `PUT /api/match`. */
export function matchRoutes(app: Hono<Bound>): void {
  app.get('/api/match', async (c) => {
    const person = await enteredByName(c, servicesIn(c));
    if (person instanceof Response) return person;
    return json(c, 200, { match: await servicesIn(c).match.offer(person.email) });
  });
  app.put('/api/match', async (c) => {
    const person = await enteredByName(c, servicesIn(c));
    if (person instanceof Response) return person;
    return bodyAnswered(c, { limit: LIMIT, forbidding: NotOwnerError }, async (text) => {
      const match = await servicesIn(c).match.match(person.email, {
        person: trackerMatchAsked(text),
        comment: '',
        lead: '',
      });
      return json(c, 200, { match });
    });
  });
}
