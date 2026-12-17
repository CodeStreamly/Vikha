// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Money's rules for every amount, not only the ones in the table of `money.test.ts`: no minor unit is lost on the way
 * to the database's text or the chart's major units and back, and the sign survives both.
 */
import assert from 'node:assert/strict';
import { fc, test } from '@fast-check/vitest';
import { decimal, major, money, moneyFromDecimal, moneyOf } from '../src/money.ts';

/** Any amount a double holds as whole minor units, in an invented currency. */
const amounts = fc.maxSafeInteger().map((minor) => money(minor, 'EUR'));

/** Amounts up to a trillion major units, where a major-unit float still holds every cent. */
const chartAmounts = fc.integer({ min: -(10 ** 14), max: 10 ** 14 }).map((minor) => money(minor, 'USD'));

test.prop([amounts])('an amount written as the database text reads back to the same minor units', (amount) => {
  assert.deepEqual(moneyFromDecimal(decimal(amount), 'EUR'), amount);
});

test.prop([amounts])('the database text of an amount is negative exactly when the amount is', (amount) => {
  assert.equal(decimal(amount).startsWith('-'), amount.minor < 0);
});

test.prop([chartAmounts])('an amount sent to the chart in major units comes back to the same minor units', (amount) => {
  assert.deepEqual(moneyOf(major(amount), 'USD'), amount);
});

test.prop([chartAmounts])('the chart amount keeps the sign of the minor units', (amount) => {
  assert.equal(Math.sign(major(amount)), Math.sign(amount.minor));
});
