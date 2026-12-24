// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The cards the invented studio's people have when the demo is made (#12): filled in by the PM through the use case,
 * and gone with the example.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { DemoCard } from '../../src/application/ports.ts';
import { STUDIO } from '../../src/infrastructure/demo/content.ts';
import { makeAgreement, makeCardFields, makeCardSent, makeCountry, makeKeptCard, makeWeek } from '../cards.ts';
import { makeNewcomer, openCopy, type MemoryCopy } from '../copying.ts';

/** The copy whose first workspace is the example, its people having these cards. */
async function withCards(...carded: readonly DemoCard[]): Promise<MemoryCopy> {
  const memory = await openCopy();
  memory.studio.carded.push(...carded);
  await memory.copy.welcome(makeNewcomer());
  return memory;
}

test('AC1 AC2: the demo’s cards are filled in by the PM, the agreement too, and say they came with the demo', async () => {
  const card = { ...makeCardSent(), ...makeAgreement() };
  const { cards } = await withCards({ person: 'dev-1', card });
  const [{ log, ...kept } = makeKeptCard()] = await cards.all();
  assert.deepEqual(kept, { person: 'dev-1', ...makeCardFields() });
  assert.deepEqual(
    log.map(({ by, action, summary, comment }) => [by, action, summary, comment]),
    [['pm-1', 'person.edit', 'Filled in the card', 'Set up with the demo']],
  );
});

test('#386 AC5: the example’s cards go with it, changed since or not, and one a person filled in stays', async () => {
  const { copy, cards } = await withCards({ person: 'dev-1', card: makeCardSent() });
  const own = makeKeptCard({ person: 'pm-1' });
  cards.kept.set('pm-1', own);
  await copy.clearExample(makeNewcomer().email);
  assert.deepEqual(await cards.all(), [own]);
});

test('everybody of the studio but the PM has a card with a role, an address, a messenger and a time zone', () => {
  const said = STUDIO.cards('2026-12-18').map(({ person, card }) => [
    person,
    card.role,
    card.email,
    card.chat,
    card.tz,
  ]);
  const row = (name: string, role: string): string[] => [
    ...[`acct-${name}`, role, `${name}@studio.example`, `@${name}`, 'Europe/Lisbon'],
  ];
  assert.deepEqual(said, [
    ...[row('nadia', 'Developer'), row('omar', 'Developer'), row('lee', 'Designer'), row('sofia', 'Designer')],
    row('theo', 'Developer'),
  ]);
});

test('#424: one of them works four days a week from the next Monday on, and nobody else has a week of their own', () => {
  const weeksOn = (day: string): unknown =>
    STUDIO.cards(day).flatMap(({ person, card }) => (card.weeks ?? []).map((week) => [person, week]));
  const week = (from: string): unknown => [['acct-omar', makeWeek({ from, hours: [8, 8, 8, 8, 0, 0, 0] })]];
  assert.deepEqual([weeksOn('2026-12-18'), weeksOn('2026-12-21')], [week('2026-12-21'), week('2026-12-28')]);
});

test('#425: one of them has worked from Poland for a year, and nobody else has a country of their own', () => {
  const countries = STUDIO.cards('2026-12-18').flatMap(({ person, card }) =>
    (card.countries ?? []).map((country) => [person, country]),
  );
  assert.deepEqual(countries, [['acct-lee', makeCountry({ from: '2025-12-18' })]]);
});

test('#426: each of them has 24 days of leave a year', () => {
  const leave = STUDIO.cards('2026-12-18').map(({ card }) => card.leave);
  assert.deepEqual([leave.length, new Set(leave.map((one) => one?.days))], [5, new Set([24])]);
});

test('one of them is employed with no end in sight, and one works by an agreement that ends in half a year', () => {
  const agreed = STUDIO.cards('2026-12-18')
    .filter(({ card }) => card.contract !== undefined)
    .map(({ person, card }) => [person, card.contract, card.contractFrom, card.contractTo, card.terms]);
  assert.deepEqual(agreed, [
    ['acct-nadia', 'employee', '2025-12-18', null, 'Two weeks’ notice on either side'],
    ['acct-omar', 'contractor', '2025-12-18', '2027-06-18', 'Paid by the month'],
  ]);
});
