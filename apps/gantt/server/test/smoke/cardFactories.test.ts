// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The factories of `test/cards.ts`: their defaults written out, an override that changes only its field, and stores that
 * keep what they are told, a card at the version it was opened on.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import {
  makeAgreement,
  makeCardChange,
  makeCardChanging,
  makeCardFields,
  makeCardSent,
  makeCardStep,
  makeKeptCard,
  MemoryCards,
  MemoryNotes,
} from '../cards.ts';
import { makeEmail } from '../factories.ts';

/** How Dana is reached and what she does. */
const CONTACTS = { role: 'Developer', email: makeEmail(), chat: '@dana', tz: 'Europe/Kyiv' };

/** What she agreed to. */
const AGREEMENT = {
  ...{ contract: 'contractor', contractFrom: '2026-01-01' },
  ...{ contractTo: '2026-12-31', terms: 'By the hour' },
};

test('a card is Dana’s, a contractor for the year, sent without the agreement', () => {
  assert.deepEqual([makeCardSent(), makeAgreement()], [CONTACTS, AGREEMENT]);
  const unset = { weeks: [], countries: [], leave: null };
  assert.deepEqual(makeCardFields({ terms: '' }), { ...CONTACTS, ...AGREEMENT, terms: '', ...unset });
  assert.deepEqual(makeKeptCard(), { person: 'dev-1', ...CONTACTS, ...AGREEMENT, ...unset, log: [] });
  assert.deepEqual(
    [makeCardSent({ role: '' }).role, makeAgreement({ terms: '' }).terms, makeKeptCard({ person: 'pm-1' }).person],
    ['', '', 'pm-1'],
  );
});

test('a change is Pat’s, by one who may set the agreement and the leave, and its line says the role was empty', () => {
  const change = { action: 'person.edit', by: 'pm-1', comment: '', summary: 'told by the page' };
  assert.deepEqual([makeCardChange(), makeCardChange({ by: 'dev-1' }).by], [change, 'dev-1']);
  const { people, ...changing } = makeCardChanging({ at: '2026-12-04T09:00' });
  assert.deepEqual(
    [changing, [...people]],
    [{ change, contacts: 'change', agreement: 'change', canSetLeave: true, at: '2026-12-04T09:00' }, ['dev-1', 'pm-1']],
  );
  assert.deepEqual(makeCardStep(), { ...change, at: '2026-12-03T14:05', before: { role: '' } });
});

test('the store of cards in memory changes only what did not change since it was opened', async () => {
  const store = new MemoryCards(makeKeptCard({ person: 'pm-1' }));
  const { person, log, ...card } = makeKeptCard();
  const kept = await store.change({ id: person, seen: 0 }, (held) => {
    assert.equal(held, null);
    return { card, step: makeCardStep() };
  });
  assert.deepEqual(kept, { ...card, person, log: [...log, makeCardStep()] });
  assert.deepEqual(await store.all(), [makeKeptCard({ person: 'pm-1' }), kept]);
  await assert.rejects(
    store.change({ id: person, seen: 0 }, () => ({ card, step: makeCardStep() })),
    /changed/u,
  );
});

test('the store of notes in memory keeps each author’s apart, and forgets one emptied', async () => {
  const [store, note] = [new MemoryNotes(), { text: 'Mine', at: '2026-12-03T14:05' }];
  await store.keep(makeEmail(), 'pm-1', note);
  await store.keep(makeEmail(), 'dev-9', note);
  await store.keep(makeEmail(), 'pm-1', { ...note, text: 'Later' });
  assert.deepEqual(await store.of(makeEmail()), { 'dev-9': note, 'pm-1': { ...note, text: 'Later' } });
  await store.keep(makeEmail(), 'pm-1', null);
  assert.deepEqual([await store.of(makeEmail()), await store.of(makeEmail('pat'))], [{ 'dev-9': note }, {}]);
});
