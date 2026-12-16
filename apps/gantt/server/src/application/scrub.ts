// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What never leaves in an error report: money amounts, secrets and tokens, emails.
 *
 * @remarks
 * Every ErrorReporter adapter passes the message, the stack and the context through `scrub` / `scrubbedContext`
 * before anything is written or sent. A value is replaced by a marker: `[money]`, `[secret]`, `[email]`.
 * Secrets: an Authorization header's value, a `Bearer` / `Basic` credential, the value of `token=`, `api_key=`,
 * `password=`, `secret=` (and their kin, `:` or `=`, quoted or not), a JWT, a run of 32 or more letters and digits
 * mixed. Emails: anything shaped `name@domain.tld`. Money: a number with a currency sign or code before or after it.
 * In a context, a key that names money or a secret has its whole value replaced; `request_id` is ours and kept.
 */

/** The hryvnia's short name in Ukrainian, written as code points so this file stays English only. */
const HRN = '\u0433\u0440\u043d';

/** Dollar, euro, pound, hryvnia and yen signs, inside a character class. */
const SIGNS = '$€£₴¥';

/** Currency codes and names. */
const CODES = `USD|EUR|UAH|GBP|PLN|CHF|CZK|JPY|CAD|AUD|SEK|NOK|DKK|USDT|hrn|${HRN}`;

/** A number, with thousands and decimals written any common way. */
const NUMBER = "\\d+(?:[ ,.\\u00a0']\\d+)*";

/** The names whose value is a secret. */
const HIDDEN = 'access[_-]?token|refresh[_-]?token|client[_-]?secret|api[_-]?key|apikey|token|password|passwd|secret';

/** A word character as Python's `\w` reads it, for the boundaries Python's `\b` draws. */
const W = '[\\p{L}\\p{N}_]';

/** Python's `\b` in any script: a word character on one side only. */
const B = `(?:(?<=${W})(?!${W})|(?<!${W})(?=${W}))`;

/** Each pattern and its marker, in the order they apply. */
const RULES: readonly (readonly [RegExp, string])[] = [
  [/(authorization["']?\s*[:=]\s*["']?)(?:(?:bearer|basic)\s+)?[^\s"',;]+/giu, '$1[secret]'],
  [new RegExp(`${B}(bearer|basic)\\s+[A-Za-z0-9._~+/=-]+`, 'giu'), '$1 [secret]'],
  [new RegExp(`${B}(${HIDDEN})(["']?\\s*[:=]\\s*["']?)[^\\s"'&,;]+`, 'giu'), '$1$2[secret]'],
  [new RegExp(`${B}eyJ[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]*`, 'gu'), '[secret]'],
  [new RegExp(`${B}(?=[A-Za-z0-9+_-]*\\d)(?=[A-Za-z0-9+_-]*[A-Za-z])[A-Za-z0-9+_-]{32,}=*`, 'gu'), '[secret]'],
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/gu, '[email]'],
  [new RegExp(`[${SIGNS}]\\s?-?${NUMBER}`, 'gu'), '[money]'],
  [new RegExp(`-?${NUMBER}\\s?[${SIGNS}]`, 'gu'), '[money]'],
  [new RegExp(`${B}(?:${CODES})\\s?-?${NUMBER}`, 'giu'), '[money]'],
  [new RegExp(`-?${NUMBER}\\s?(?:${CODES})(?![A-Za-z])`, 'giu'), '[money]'],
];

/** A context key that names money. */
const MONEY_KEY = /amount|price|fee|rate|total|salary|money/iu;

/** A context key that names a secret. */
const SECRET_KEY = /token|password|secret|authorization|cookie|key/iu;

/** The context keys that are ours and kept as they are. */
const KEPT = new Set(['request_id']);

/** The text with every money amount, secret and email replaced by its marker. */
export function scrub(text: string): string {
  return RULES.reduce((out, [pattern, marker]) => out.replace(pattern, marker), text);
}

/** The context with each value scrubbed, and a value whose key names money or a secret replaced whole. */
export function scrubbedContext(context: Readonly<Record<string, string>>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(context).map(([key, value]) => {
      if (KEPT.has(key)) return [key, value];
      if (SECRET_KEY.test(key)) return [key, '[secret]'];
      return [key, MONEY_KEY.test(key) ? '[money]' : scrub(value)];
    }),
  );
}
