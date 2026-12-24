// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The checks of a card saved with what it holds from a day on, the same for its working weeks and its countries. */
import assert from 'node:assert/strict';
import { changedCard, type CardSent, type CardStep, type ChangedCard } from '../src/domain/keepingCards.ts';
import { makeCardChanging, makeCardFields, makeCardSent, makeKeptCard } from './cards.ts';

/** The weeks of a card, or its countries. */
type FromDays = Required<Pick<CardSent, 'weeks'>> | Required<Pick<CardSent, 'countries'>>;

/** The card and what it was before, once Pat saves this over Dana's card that holds these. */
function savedOver(held: FromDays, sent: Partial<CardSent>): [ChangedCard['card'], CardStep['before']] {
  const { card, step } = changedCard(makeKeptCard(held), makeCardSent(sent), makeCardChanging());
  return [card, step.before];
}

/** Asserts that these sent over those held are kept, the rest of the card as it was, and told with those held before. */
export function assertSetOver(held: FromDays, sent: FromDays): void {
  assert.deepEqual(savedOver(held, sent), [{ ...makeCardFields(), ...sent }, held]);
}

/** Asserts that a card sent with a new role alone keeps these as they were and tells of the role alone. */
export function assertLeftAsHeld(held: FromDays): void {
  const lead = { ...makeCardFields(), role: 'Lead', ...held };
  assert.deepEqual(savedOver(held, { role: 'Lead' }), [lead, { role: 'Developer' }]);
}
