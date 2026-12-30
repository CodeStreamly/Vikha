// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What a report of an error holds when it leaves the page: the error's name, message and stack, scrubbed.
 *
 * @remarks
 * Scrubbing takes out what must never leave the page: money amounts, tokens and other secrets, the values of
 * Authorization headers, and email addresses. Each is replaced by a marker naming what was there.
 */
import type { ReportContext } from './ports.ts';

/** One error as a report carries it. */
interface ReportedError {
  readonly name: string;
  readonly message: string;
  readonly stack: string | null;
}

/** A report as it leaves the page: the error and its context, both scrubbed. */
interface ErrorReport {
  readonly error: ReportedError;
  readonly context: ReportContext;
}

/** The currency codes a money amount is written with. */
const CODES = 'USD|EUR|UAH|GBP|PLN|CHF|CAD|JPY';

/** What is replaced, in this order (secrets before money, so `token=1234` is a secret), and with what. */
const SCRUBBED: readonly (readonly [RegExp, string])[] = [
  [/\b(authorization\s*["']?\s*[:=]\s*)[^\n,;}]+/gi, '$1[secret]'],
  [/\b(Bearer|Basic)\s+[\w.~+/=-]+/g, '$1 [secret]'],
  [/\beyJ[\w-]+\.[\w-]+\.[\w-]+/g, '[secret]'],
  [
    /\b((?:access[_-]?|refresh[_-]?|api[_-]?|client[_-]?)?(?:token|key|secret|password|passwd|pwd)s?)(["']?\s*[:=]\s*["']?)[^\s"'&,;}]+/gi,
    '$1$2[secret]',
  ],
  [/[\w.%+-]+@[\w-]+(?:\.[\w-]+)*\.[A-Za-z]{2,}/g, '[email]'],
  [/[$€£₴¥]\s?\d[\d,. ]*\d|[$€£₴¥]\s?\d/g, '[money]'],
  [new RegExp(`\\b(?:${CODES})\\s?\\d[\\d,.]*|\\b\\d[\\d,.]*\\s?(?:${CODES})\\b`, 'g'), '[money]'],
  [/(?=[\w+-]*\d)(?=[\w+-]*[A-Za-z])[\w+-]{32,}={0,2}/g, '[secret]'],
];

/** The text with money amounts, secrets, Authorization values and email addresses replaced by markers. */
export function scrub(text: string): string {
  return SCRUBBED.reduce((scrubbed, [pattern, marker]) => scrubbed.replace(pattern, marker), text);
}

/** The name, message and stack of whatever was thrown: an Error, or any other value as its text. */
function described(error: unknown): ReportedError {
  if (error instanceof Error) return { name: error.name, message: error.message, stack: error.stack ?? null };
  return { name: 'NonError', message: String(error), stack: null };
}

/** What was thrown says: an Error's message, or any other value as its text. */
export function wordsOf(error: unknown): string {
  return described(error).message;
}

/** The report of an error with its context, every text in it scrubbed. */
export function errorReport(error: unknown, context: ReportContext): ErrorReport {
  const { name, message, stack } = described(error);
  return {
    error: { name: scrub(name), message: scrub(message), stack: stack === null ? null : scrub(stack) },
    context: Object.fromEntries(Object.entries(context).map(([key, value]) => [key, scrub(value)])),
  };
}
