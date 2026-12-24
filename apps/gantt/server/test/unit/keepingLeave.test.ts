// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The days of leave a year a card keeps (#426): set and cleared by one who edits time off, to a tenth, from none to a
 * whole year, and as they were whoever else saves the card.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { changedCard } from '../../src/domain/keepingCards.ts';
import { FieldRefusedError } from '../../src/domain/recording.ts';
import { makeCardChanging, makeCardFields, makeCardSent, makeKeptCard } from '../cards.ts';

/** Dana's card as kept, with 24 days of leave a year. */
const HELD = makeKeptCard({ leave: { days: 24 } });

test('AC1: days of leave are set, changed and cleared, each time told with what they were', () => {
  const change = (held: typeof HELD, days: number | null): unknown => {
    const leave = days === null ? null : { days };
    const { card, step } = changedCard(held, makeCardSent({ leave }), makeCardChanging());
    return [card.leave, step.before];
  };
  assert.deepEqual(
    [change(makeKeptCard(), 24), change(HELD, 25.54), change(HELD, null)],
    [
      [{ days: 24 }, { leave: null }],
      [{ days: 25.5 }, { leave: { days: 24 } }],
      [null, { leave: { days: 24 } }],
    ],
  );
});

test('AC1: a year gives from no day to 366, anything else is refused at its field', () => {
  const kept = [0, 366].map(
    (days) => changedCard(null, makeCardSent({ leave: { days } }), makeCardChanging()).card.leave,
  );
  assert.deepEqual(kept, [{ days: 0 }, { days: 366 }]);
  const refusal = { name: 'RefusedError', field: 'leave', message: 'the days of leave a year are from 0 to 366' };
  const setting = (days: number) => () => changedCard(HELD, makeCardSent({ leave: { days } }), makeCardChanging());
  assert.throws(setting(-0.1), refusal);
  assert.throws(setting(366.1), FieldRefusedError);
});

test('AC6: a card saved by one who may not edit time off keeps the days as they were, whatever is sent', () => {
  const changing = makeCardChanging({ canSetLeave: false });
  const saved = [makeCardSent({ role: 'Lead' }), makeCardSent({ role: 'Lead', leave: { days: 400 } })].map((sent) => {
    const { card, step } = changedCard(HELD, sent, changing);
    return [card, step.before];
  });
  const expected = [{ ...makeCardFields(), role: 'Lead', leave: { days: 24 } }, { role: 'Developer' }];
  assert.deepEqual(saved, [expected, expected]);
  assert.throws(() => changedCard(HELD, makeCardSent({ leave: null }), changing), /nothing of the card changed/u);
});

test('a card sent without the days leaves them as they were', () => {
  const { card } = changedCard(HELD, makeCardSent({ role: 'Lead' }), makeCardChanging());
  assert.deepEqual(card.leave, { days: 24 });
});
