// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The cards of the invented studio's people, filled in when the demo was made through the use case the page calls. */
import { DEMO_ASKER } from './demoSources.ts';
import { keepCard, type CardSources } from './personCards.ts';
import type { Clock, DemoContent } from './ports.ts';

/** What the cards are filled in through: what a card is kept with, the clock saying the day too. */
interface CardingSources extends CardSources {
  readonly clock: Clock;
}

/** Fill in the demo's cards as the PM, for this reason. */
export async function cardDemo(sources: CardingSources, content: DemoContent, comment: string): Promise<void> {
  const change = { action: 'person.edit', by: content.seat, comment, summary: 'Filled in the card' } as const;
  for (const { person, card } of content.cards(sources.clock.today())) {
    await keepCard(sources, { person, seen: 0, card }, { asker: DEMO_ASKER, change });
  }
}
