// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The local server's endpoint of people's cards (`apps/gantt/server/src/interface/cards.ts`) as the page's CardsStore. */
import type { CardsStore, WindowPerson } from '../application/personCards.ts';
import { answered, holds, jsonRequest, type Fetch } from './serverAnswer.ts';

/** What the endpoint answers: the person as the viewer sees them, or why the card was refused. */
interface Kept {
  person: WindowPerson;
  error?: string;
}

/** The cards over HTTP: what a card says, the weeks, countries and leave of its person and the change, over the history it was opened with. */
export function httpPersonCards(fetchFn: Fetch<'POST'>): CardsStore {
  return {
    save: async (person, { action, by, comment, summary }) => {
      const { log = [], ...said } = person.card ?? {};
      const { weeks, countries, leave } = person;
      const days = {
        ...(weeks === undefined ? {} : { weeks }),
        ...(countries === undefined ? {} : { countries }),
        ...(leave === undefined ? {} : { leave }),
      };
      const card = { ...{ role: '', email: '', chat: '', tz: '' }, ...said, ...days };
      const sent = jsonRequest('POST', { seen: log.length, card, change: { action, by, comment, summary } });
      const reply = await fetchFn(`/api/people/${encodeURIComponent(person.id)}/card`, sent);
      return { ...person, ...(await answered(reply, holds<Kept>('person'))).person };
    },
  };
}
