// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What a change makes of a person's card (#12): the fields as sent, the agreement only by one who is sent it, what each
 * changed field was before, and a card that does not fit refused.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { changedCard, withCard, type CardChanging, type CardSent } from '../../src/domain/keepingCards.ts';
import { FieldRefusedError, RefusedError } from '../../src/domain/recording.ts';
import {
  makeAgreement,
  makeCardChange,
  makeCardChanging,
  makeCardFields,
  makeCardSent,
  makeCardStep,
  makeKeptCard,
} from '../cards.ts';
import { makeEmail } from '../factories.ts';

/** No agreement at all. */
const NO_AGREEMENT = { contract: 'none', contractFrom: null, contractTo: null, terms: '' } as const;

test('AC1: a first card is kept as sent, with no space around it, and what each field was before', () => {
  const changing = makeCardChanging({ change: makeCardChange({ comment: ' Met her ' }) });
  const { card, step } = changedCard(null, makeCardSent({ role: ' Developer ', chat: ' @dana ', email: '' }), changing);
  assert.deepEqual(card, { ...makeCardFields(NO_AGREEMENT), email: '' });
  assert.deepEqual(step, makeCardStep({ comment: 'Met her', before: { role: '', chat: '', tz: '' } }));
});

test('AC2: one who is sent the agreement changes it, and only what changed is told', () => {
  const sent = { ...makeCardSent(), ...makeAgreement({ contractTo: null, terms: ' By the month ' }) };
  const { card, step } = changedCard(makeKeptCard(), sent, makeCardChanging());
  assert.deepEqual(card, makeCardFields({ contractTo: null, terms: 'By the month' }));
  assert.deepEqual(step.before, { contractTo: '2026-12-31', terms: 'By the hour' });
});

test('AC2: the agreement left out by one who is sent it stays as it was', () => {
  const { card } = changedCard(makeKeptCard(), makeCardSent({ role: 'Lead' }), makeCardChanging());
  assert.deepEqual(card, { ...makeCardFields(), role: 'Lead' });
});

test('AC2: with no agreement its days are gone, and its terms stay', () => {
  const sent = { ...makeCardSent(), ...makeAgreement({ contract: 'none' }) };
  const { card } = changedCard(makeKeptCard(), sent, makeCardChanging());
  assert.deepEqual(card, makeCardFields({ ...NO_AGREEMENT, terms: 'By the hour' }));
});

test('AC3: whatever one who is not sent the agreement sends of it, it stays and is told in no line', () => {
  const sent = { ...makeCardSent({ role: 'Lead' }), ...makeAgreement({ contract: 'employee', terms: 'Mine' }) };
  const { card, step } = changedCard(makeKeptCard(), sent, makeCardChanging({ agreement: 'closed' }));
  assert.deepEqual(card, { ...makeCardFields(), role: 'Lead' });
  assert.deepEqual(step.before, { role: 'Developer' });
});

test('AC3: a change of the agreement alone by one who is not sent it changes nothing', () => {
  const sent = { ...makeCardSent(), ...makeAgreement({ terms: 'Mine' }) };
  assert.throws(
    () => changedCard(makeKeptCard(), sent, makeCardChanging({ agreement: 'closed' })),
    new RefusedError('nothing of the card changed'),
  );
});

test('what one is told of a card and may not change is sent back as it was, or the save is refused', () => {
  const [other, terms] = [makeCardSent({ role: 'Lead' }), makeAgreement({ terms: 'By the month' })];
  const [reads, agrees] = [makeCardChanging({ agreement: 'see' }), makeCardChanging({ contacts: 'see' })];
  const save = (sent: CardSent, changing: CardChanging): unknown => {
    try {
      return Object.keys(changedCard(makeKeptCard(), sent, changing).step.before);
    } catch (error: unknown) {
      return String(error);
    }
  };
  assert.deepEqual(
    [
      ...[save({ ...other, ...makeAgreement() }, reads), save({ ...makeCardSent(), ...terms }, agrees)],
      ...[save({ ...other, ...terms }, reads), save({ ...other, ...terms }, agrees)],
      save({ ...makeCardSent(), leave: { days: 20 } }, agrees),
    ],
    [
      ...[['role'], ['terms']],
      'LackingRightError: You may not edit the contracts of this workspace',
      'LackingRightError: You may not edit the people of this workspace',
      'LackingRightError: You may not edit the people of this workspace',
    ],
  );
});

test('the agreement is kept by one the rest of the card is closed to, and the rest stays', () => {
  const sent = { ...makeCardSent({ role: '' }), ...makeAgreement({ terms: 'By the month' }), leave: { days: 20 } };
  const { card } = changedCard(makeKeptCard(), sent, makeCardChanging({ contacts: 'closed' }));
  assert.deepEqual(card, makeCardFields({ terms: 'By the month' }));
});

test('an address is kept with no space around it', () => {
  const { card } = changedCard(null, makeCardSent({ email: ` ${makeEmail()} ` }), makeCardChanging());
  assert.equal(card.email, 'dana@acme.example');
});

/** The field one who is sent the agreement is refused for. */
function refusedField(over: Partial<CardSent>): string {
  try {
    changedCard(null, { ...makeCardSent(), ...makeAgreement(), ...over }, makeCardChanging());
    return 'kept';
  } catch (error: unknown) {
    return error instanceof FieldRefusedError ? error.field : String(error);
  }
}

test('an address that is none, or more than one, and a last day before the first are refused for their field', () => {
  assert.deepEqual(
    [
      refusedField({ email: 'dana at home' }),
      refusedField({ email: `Dana ${makeEmail()}` }),
      refusedField({ email: `${makeEmail()} ${makeEmail('kim')}` }),
      refusedField({ contractTo: '2025-12-31' }),
      refusedField({ contractTo: '2026-01-01' }),
      refusedField({ contractFrom: null }),
    ],
    ['email', 'email', 'email', 'contractTo', 'kept', 'kept'],
  );
});

test('a last day before the first is refused in words the form shows', () => {
  const sent = { ...makeCardSent(), ...makeAgreement({ contractTo: '2025-12-31' }) };
  assert.throws(() => changedCard(null, sent, makeCardChanging()), {
    ...{ field: 'contractTo', message: 'the last day cannot be before the first' },
  });
});

test('a change by nobody of the plan is refused', () => {
  const change = makeCardChange({ by: 'dev-9' });
  assert.throws(() => changedCard(null, makeCardSent(), makeCardChanging({ change })), RefusedError);
});

test('a card is shown with its history, only a line that tells nothing of the agreement marked so', () => {
  const [open, closed, both] = [{ role: '' }, { terms: '' }, { role: '', contractFrom: null }];
  const log = [open, closed, both].map((before) => makeCardStep({ before }));
  const line = { ...makeCardChange(), at: makeCardStep().at };
  const dana = { id: 'dev-1', name: 'Dana', short: 'D', norm: 40 };
  assert.deepEqual(withCard(dana, makeKeptCard({ log })), {
    ...dana,
    card: { ...makeCardSent(), ...makeAgreement(), log: [{ ...line, money: false }, line, line] },
    ...{ weeks: [], countries: [], leave: null },
  });
});
