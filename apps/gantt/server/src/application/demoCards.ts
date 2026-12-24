// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The cards of the invented studio's people, filled in when the demo was made through the use case the page calls. */
import { ROLE_TEMPLATES } from '@vikha/domain';
import { keepCard, type CardSources } from './personCards.ts';
import type { CardsStore, Clock, DemoContent, TeamSource } from './ports.ts';
import type { PlanService } from './refresh.ts';

/** The parts the cards are filled in through. */
export interface CardingParts {
  readonly plans: PlanService;
  readonly cards: CardsStore;
  readonly clock: Clock;
  readonly team: TeamSource;
}

/** Fill in the demo's cards as the PM, for this reason. */
export async function cardDemo(parts: CardingParts, content: DemoContent, comment: string): Promise<void> {
  const { plans, cards, clock, team } = parts;
  const sources: CardSources = { plans, cards, clock, copy: { held: () => null, team: () => team.read() } };
  const asker = { access: ROLE_TEMPLATES.owner, email: null };
  const change = { action: 'person.edit', by: content.seat, comment, summary: 'Filled in the card' } as const;
  for (const { person, card } of content.cards(clock.today())) {
    await keepCard(sources, { person, seen: 0, card }, { asker, change });
  }
}
