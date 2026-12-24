// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The countries a card keeps (#425): in the order of their days, one that counted already left out, two from one day
 * refused for the field the window shows it at.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { countriesOf } from '../../src/domain/keepingCountries.ts';
import { makeCountry } from '../cards.ts';
import { assertLeftAsHeld, assertSetOver } from '../savedCards.ts';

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
  const german = makeCountry({ from: '2026-12-21', country: 'DE' });
  assertSetOver({ countries: [makeCountry()] }, { countries: [makeCountry(), german] });
});

test('a card sent without its countries leaves them as they were', () => {
  assertLeftAsHeld({ countries: [makeCountry()] });
});

test('two countries from one day are refused at the day they count from', () => {
  assert.throws(() => countriesOf([makeCountry(), makeCountry({ country: 'DE' })]), {
    name: 'RefusedError',
    field: 'landFrom',
  });
});
