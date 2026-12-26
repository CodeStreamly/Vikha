// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Money as the server and the page keep it: whole minor units (cents) with the currency, never a float.
 *
 * @remarks
 * PostgreSQL keeps an amount as `numeric(14, 2)` and hands it over as text; `moneyFromDecimal` reads that text digit
 * by digit, so no binary fraction ever touches a stored amount. The chart's JSON carries an amount as a number of
 * major units (`1234.5`), the design system's contract: `major` gives it, `moneyOf` reads it back, rounded to the cent
 * as Python's `round(x, 2)` rounds (`roundHalfEven`), the rule the server always followed.
 */

/** An amount of one currency in whole minor units: `{ minor: 123450, currency: 'EUR' }` is 1234.50 EUR. */
export interface Money {
  readonly minor: number;
  readonly currency: string;
}

/** Where a rate came from: the NBU's official rate, or typed by hand. */
export type RateSource = 'nbu' | 'manual';

/** Minor units in one major unit: every currency the chart knows has cents. */
const MINOR_PER_MAJOR = 100;

/** A decimal number as PostgreSQL writes it: an optional minus, digits, and at most two decimals. */
const DECIMAL = /^(-?)(\d+)(?:\.(\d{1,2}))?$/;

/**
 * An amount of whole minor units.
 *
 * @throws RangeError when `minor` is not a whole number a double holds exactly.
 */
export function money(minor: number, currency: string): Money {
  if (!Number.isSafeInteger(minor)) throw new RangeError(`not a whole number of minor units: ${String(minor)}`);
  return { minor, currency };
}

/**
 * A number rounded to `digits` decimals exactly as Python's `round(x, digits)` rounds it.
 *
 * @remarks
 * Python rounds the double's exact value and breaks a true tie to the even digit; a tie at `digits` decimals exists
 * only when `x × 2^(digits+1)` is an odd whole number (any other halfway case is not a double). Every other case is
 * the correctly rounded decimal, which `toFixed` gives.
 */
export function roundHalfEven(x: number, digits: number): number {
  const halves = x * 2 ** (digits + 1);
  if (Number.isInteger(halves) && halves % 2 !== 0) {
    const scale = 10 ** digits;
    const down = Math.floor(x * scale);
    return (down % 2 === 0 ? down : down + 1) / scale;
  }
  return Number(x.toFixed(digits));
}

/** An amount in major units (a float from JSON or a file), rounded to the cent as the server always rounded. */
export function moneyOf(amount: number, currency: string): Money {
  return money(Math.round(roundHalfEven(amount, 2) * MINOR_PER_MAJOR), currency);
}

/**
 * An amount as PostgreSQL's `numeric` writes it (`"1234.50"`), read exactly.
 *
 * @throws RangeError when the text is not such a number.
 */
export function moneyFromDecimal(text: string, currency: string): Money {
  const parts = DECIMAL.exec(text);
  if (parts === null) throw new RangeError(`not an amount: ${text}`);
  const [, sign = '', whole = '0', cents = ''] = parts;
  const minor = Number(whole) * MINOR_PER_MAJOR + Number(cents.padEnd(2, '0'));
  return money(sign === '-' ? -minor : minor, currency);
}

/** The amount in major units, as the chart's JSON carries it. */
export function major(amount: Money): number {
  return amount.minor / MINOR_PER_MAJOR;
}

/** The amount as PostgreSQL's `numeric` reads it, exactly: `"1234.50"`. */
export function decimal(amount: Money): string {
  const sign = amount.minor < 0 ? '-' : '';
  const units = Math.abs(amount.minor);
  const cents = String(units % MINOR_PER_MAJOR).padStart(2, '0');
  return `${sign}${String(Math.floor(units / MINOR_PER_MAJOR))}.${cents}`;
}
