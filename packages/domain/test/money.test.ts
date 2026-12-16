// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Money in whole minor units: read exactly from the database's text, rounded from a float as Python rounds, and
 * written back as major units and as text, with no float ever in a stored amount.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { decimal, major, money, moneyFromDecimal, moneyOf, roundHalfEven } from '../src/money.ts';

test('an amount of whole minor units keeps them and its currency', () => {
  assert.deepEqual(money(123450, 'EUR'), { minor: 123450, currency: 'EUR' });
});

test('a fraction of a minor unit or a number past a double is refused', () => {
  assert.throws(() => money(1.5, 'USD'), /not a whole number of minor units: 1.5/);
  assert.throws(() => money(2 ** 53, 'USD'), RangeError);
});

test('the database text is read digit by digit', () => {
  assert.deepEqual(moneyFromDecimal('1234.50', 'EUR'), { minor: 123450, currency: 'EUR' });
  assert.deepEqual(moneyFromDecimal('0.07', 'USD'), { minor: 7, currency: 'USD' });
  assert.deepEqual(moneyFromDecimal('12', 'USD'), { minor: 1200, currency: 'USD' });
  assert.deepEqual(moneyFromDecimal('3.5', 'USD'), { minor: 350, currency: 'USD' });
  assert.deepEqual(moneyFromDecimal('-3.05', 'USD'), { minor: -305, currency: 'USD' });
});

test('text that is no amount is refused', () => {
  assert.throws(() => moneyFromDecimal('1.234', 'USD'), /not an amount: 1.234/);
  assert.throws(() => moneyFromDecimal('', 'USD'), RangeError);
  assert.throws(() => moneyFromDecimal('1e3', 'USD'), RangeError);
});

test('a float is rounded to the cent as the server always rounded', () => {
  assert.deepEqual(moneyOf(1234.5, 'EUR'), { minor: 123450, currency: 'EUR' });
  assert.deepEqual(moneyOf(0.125, 'USD'), { minor: 12, currency: 'USD' });
  assert.deepEqual(moneyOf(0.375, 'USD'), { minor: 38, currency: 'USD' });
  assert.deepEqual(moneyOf(2.675, 'USD'), { minor: 267, currency: 'USD' });
  assert.deepEqual(moneyOf(1018.181818, 'USD'), { minor: 101818, currency: 'USD' });
});

test('the wire number and the database text come back from minor units', () => {
  assert.equal(major(money(123450, 'EUR')), 1234.5);
  assert.equal(decimal(money(123450, 'EUR')), '1234.50');
  assert.equal(decimal(money(7, 'USD')), '0.07');
  assert.equal(decimal(money(-305, 'USD')), '-3.05');
  assert.equal(decimal(money(0, 'USD')), '0.00');
});

test('rounding breaks a true tie to the even digit and rounds everything else to the nearest', () => {
  assert.equal(roundHalfEven(0.5, 0), 0);
  assert.equal(roundHalfEven(1.5, 0), 2);
  assert.equal(roundHalfEven(2.5, 0), 2);
  assert.equal(roundHalfEven(0.125, 2), 0.12);
  assert.equal(roundHalfEven(0.375, 2), 0.38);
  assert.equal(roundHalfEven(1.005, 2), 1);
  assert.equal(roundHalfEven(1.2345678, 6), 1.234568);
  assert.equal(roundHalfEven(1 / 3, 2), 0.33);
  assert.equal(roundHalfEven(2.675, 2), 2.67);
});
