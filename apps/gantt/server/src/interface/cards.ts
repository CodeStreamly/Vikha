// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * People's cards and the notes on them, over HTTP (#12): `POST /api/people/<id>/card` keeps a card and answers the
 * person as whoever saved it sees them; `GET /api/notes` gives a member's own notes, `PUT /api/notes` keeps one.
 *
 * @remarks
 * Answers: 200, 400 a malformed body, 403 one who may not edit people (or see them, for a note), 404 a person they do
 * not see, 409 a card changed since it was opened, 422 a card or a note that does not fit.
 */
import type { Hono } from 'hono';
import { workspaceSources } from '../application/copyParts.ts';
import type { TimeOffSources } from '../application/keptTimeOff.ts';
import { keepCard } from '../application/personCards.ts';
import { keepNote, ownNotes } from '../application/personNotes.ts';
import { json, type Bound, type Ctx } from './answering.ts';
import { cardSave, noteSave } from './cardBodies.ts';
import { authored, saved } from './money.ts';
import { servicesIn } from './requestWorkspace.ts';
import { askerIn } from './rights.ts';
import type { Services } from './services.ts';

/** What a card is called in its answer and its refusals. */
const CARD = { name: 'person', what: 'card' } as const;

/** What a note is called in them. */
const NOTE = { name: 'note', what: 'note', missing: 'person' } as const;

/** What the cards, the notes and the time off of people are kept with. */
type PersonSources = Parameters<typeof keepCard>[0] & Parameters<typeof keepNote>[0] & TimeOffSources;

/** What is kept of people, in whichever workspace the copy holds at each. */
export function personSources(services: Services): PersonSources {
  const { cards, notes, timeOff } = services;
  return { ...workspaceSources(services), cards, notes, timeOff };
}

/** The person's card kept as the body says, by the person of the plan the request comes from. */
function cardKept(c: Ctx, person: string): Promise<Response> {
  const services = servicesIn(c);
  return saved(c, CARD, async (text) => {
    const { card, seen, change } = cardSave(text);
    const by = { asker: askerIn(c, services), change: await authored(c, services, change) };
    return keepCard(personSources(services), { person, card, seen }, by);
  });
}

/** The asker's note kept as the body says. */
function noteKept(c: Ctx): Promise<Response> {
  const services = servicesIn(c);
  return saved(c, NOTE, (text) => keepNote(personSources(services), noteSave(text), askerIn(c, services)));
}

/** The routes of the cards and the notes. */
export function cardRoutes(app: Hono<Bound>): void {
  app.post('/api/people/:person/card', (c) => cardKept(c, c.req.param('person')));
  app.get('/api/notes', async (c) => {
    const services = servicesIn(c);
    return json(c, 200, { notes: await ownNotes(personSources(services), askerIn(c, services)) });
  });
  app.put('/api/notes', (c) => noteKept(c));
}
