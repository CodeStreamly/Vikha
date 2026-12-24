// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The countries a card keeps (#425): in the order of their days, one that counted already left out, two from one day
 * refused for the field the window shows it at.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { changedCard } from '../../src/domain/keepingCards.ts';
import { countriesOf } from '../../src/domain/keepingCountries.ts';
import { makeCardChanging, makeCardFields, makeCardSent, makeCountry, makeKeptCard } from '../cards.ts';

test('AC5: the countries are kept the earliest first, one that counted already left out', () => {
  const [polish, again] = [makeCountry(), makeCountry({ from: '2026-12-14' })];
  const [german, workspaces] = [
    makeCountry({ from: '2026-12-21', country: 'DE' }),
    makeCountry({ from: '2027-01-04', country: null }),
  ];
  assert.deepEqual(countriesOf([workspaces, german, again, polish]), [polish, german, workspaces]);
  assert.deepEqual(countriesOf([]), []);
});

test('AC2: the workspace’s country chosen before any other is nothing to keep, «no holidays» is', () => {
  const [workspaces, none] = [makeCountry({ country: null }), makeCountry({ country: 'none' })];
  assert.deepEqual([countriesOf([workspaces]), countriesOf([none])], [[], [none]]);
});

test('AC5: a set country is told with what the countries were before, and the rest of the card stays', () => {
  const held = makeKeptCard({ countries: [makeCountry()] });
  const countries = [makeCountry(), makeCountry({ from: '2026-12-21', country: 'DE' })];
  const { card, step } = changedCard(held, { ...makeCardSent(), countries }, makeCardChanging());
  assert.deepEqual([card, step.before], [{ ...makeCardFields(), countries }, { countries: [makeCountry()] }]);
});

test('a card sent without its countries leaves them as they were', () => {
  const held = makeKeptCard({ countries: [makeCountry()] });
  const { card, step } = changedCard(held, makeCardSent({ role: 'Lead' }), makeCardChanging());
  assert.deepEqual([card.countries, step.before], [[makeCountry()], { role: 'Developer' }]);
});

test('two countries from one day are refused at the day they count from', () => {
  assert.throws(() => countriesOf([makeCountry(), makeCountry({ country: 'DE' })]), {
    name: 'RefusedError',
    field: 'landFrom',
  });
});
