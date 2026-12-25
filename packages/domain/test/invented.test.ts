// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The invented values the factories of every package draw from: the same after each start over, two of a kind never
 * alike, an email that reaches nobody, a day that never depends on today, and what of a factory was typed by hand told
 * by its field.
 */
import assert from 'node:assert/strict';
import { afterEach, test, vi } from 'vitest';
import { decimal, moneyOf } from '../src/money.ts';
import {
  inventAmount,
  inventCompany,
  inventDay,
  inventDays,
  inventPerson,
  inventRecordId,
  sameUnderTwoSeeds,
  startOver,
} from './invented.ts';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

/** One of everything there is to invent. */
function makeOneOfEach(): object {
  return {
    person: inventPerson(),
    company: inventCompany(),
    id: inventRecordId('PL'),
    amount: inventAmount(),
    day: inventDay(),
    days: inventDays(),
  };
}

/** This many draws, one after another. */
function drawn<T>(count: number, draw: () => T): T[] {
  return Array.from({ length: count }, draw);
}

test('AC2: after starting over the same values come again, whatever was drawn before', () => {
  startOver();
  const first = makeOneOfEach();
  drawn(20, makeOneOfEach);
  startOver();
  assert.deepEqual(makeOneOfEach(), first);
});

test('AC2: under another seed every value is another one', () => {
  assert.deepEqual(sameUnderTwoSeeds(makeOneOfEach), {});
});

test('AC2: `VIKHA_DATA_SEED` names the seed a run starts over from', () => {
  startOver(7);
  const underSeven = makeOneOfEach();
  vi.stubEnv('VIKHA_DATA_SEED', '7');
  startOver();
  assert.deepEqual(makeOneOfEach(), underSeven);
});

const firstDrawn = new Set<string>();
for (const place of ['one test', 'the next, in whichever order they run']) {
  test(`AC2: the generator starts over before every test: the first person of ${place}`, () => {
    firstDrawn.add(inventPerson().name);
    assert.equal(firstDrawn.size, 1);
  });
}

test('AC3: no two people share a name or an email, and no two companies a name', () => {
  const people = drawn(4000, inventPerson);
  const kinds = [people.map(({ name }) => name), people.map(({ email }) => email), drawn(1000, inventCompany)];
  assert.deepEqual(
    kinds.map((kind) => new Set(kind).size),
    [4000, 4000, 1000],
  );
});

test('AC3: record ids are numbered from 1 after every start over, one count for every prefix', () => {
  startOver();
  const before = [inventRecordId('PL'), inventRecordId('PL'), inventRecordId('CO')];
  startOver();
  assert.deepEqual([before, inventRecordId('CO')], [['PL-1', 'PL-2', 'CO-3'], 'CO-1']);
});

test('AC4: an email is the person’s name at a company of `.example`, a domain nobody can own', () => {
  const odd = drawn(1000, inventPerson).filter(
    ({ email }) => !/^[a-z]+(?:\.[a-z]+)+@[a-z]+(?:-[a-z]+)*\.example$/u.test(email),
  );
  assert.deepEqual(odd, []);
});

test('AC4: a day is any day of 2026 and 2027, and no other', () => {
  const days = drawn(20_000, inventDay).sort();
  assert.deepEqual([days[0], days.at(-1), new Set(days).size], ['2026-01-01', '2027-12-31', 730]);
});

test('AC4: three days come in rising order, inside the same two years', () => {
  const spans = drawn(20_000, inventDays);
  const days = spans.flat().sort();
  assert.deepEqual(
    [spans.filter(([first, second, third]) => first >= second || second >= third), days[0], days.at(-1)],
    [[], '2026-01-01', '2027-12-31'],
  );
});

test('AC4: a day is the same whatever today is', () => {
  startOver();
  const now = [inventDay(), inventDays()];
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2031-05-17T12:00:00Z'));
  startOver();
  assert.deepEqual([inventDay(), inventDays()], now);
});

test('a company is one or two words, with no comma', () => {
  const odd = drawn(1000, inventCompany).filter((name) => !/^[^\s,]+(?: [^\s,]+)?$/u.test(name));
  assert.deepEqual(odd, []);
});

test('an amount is a whole number of at least three digits, which the domain’s money keeps to the unit', () => {
  const texts = drawn(5000, () => decimal(moneyOf(inventAmount(), 'EUR')));
  assert.deepEqual(
    texts.filter((text) => !/^[1-9]\d{2,}\.00$/u.test(text)),
    [],
  );
});

test('AC5: of what a factory builds, a value typed by hand is told by its field, at any depth, and a drawn one is not', () => {
  const makeRecord = (): object => ({
    id: inventRecordId('PL'),
    owner: 'dev-1',
    received: [{ amount: inventAmount(), currency: 'EUR' }],
    log: [],
    closed: null,
  });
  assert.deepEqual(sameUnderTwoSeeds(makeRecord), {
    owner: 'dev-1',
    'received.0.currency': 'EUR',
    log: [],
    closed: null,
  });
});

test('AC5: a record id typed by hand is told, though a drawn one is numbered alike under every seed', () => {
  assert.deepEqual(
    sameUnderTwoSeeds(() => ({ typed: 'PL-1', drawn: inventRecordId('PL') })),
    { typed: 'PL-1' },
  );
});

test('after two seeds were compared the test goes on from its own seed', () => {
  startOver();
  const first = makeOneOfEach();
  sameUnderTwoSeeds(makeOneOfEach);
  assert.deepEqual(makeOneOfEach(), first);
});
