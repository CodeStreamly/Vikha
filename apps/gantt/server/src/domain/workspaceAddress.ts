// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A workspace's own part of its address, such as `acme`: what it may hold, what is made from a name, and which are kept
 * for Vikha itself.
 *
 * @remarks
 * One label of a host name (RFC 1035, 2.3.1): lower case Latin letters, digits and dashes, no dash at an end, 63
 * characters at most, and at least one letter, so it never reads as a number. The page holds the same rule and the
 * same suggestion from a name (the design system's `GanttAddress`): the two must agree. What is kept is known here
 * only, and is told as taken.
 *
 * Cyrillic letters are written by their code points: the repository is in English.
 */
import { RefusedError } from './recording.ts';

/** The longest an address may be: one label of a host name. */
const LIMIT = 63;

/** The longest start of an address a number is put after: a dash and five digits still fit. */
const STEM_LIMIT = 57;

/** What an address may hold, save for its letter. */
const SHAPE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/u;

/** What an address starts with when its name gives no Latin letter. */
const NAMELESS = 'workspace';

/** The Latin of the Cyrillic letters U+0430 to U+044F, in their order; a hard and a soft sign give nothing. */
const CYRILLIC = [
  ...['a', 'b', 'v', 'g', 'd', 'e', 'zh', 'z', 'i', 'y', 'k', 'l', 'm', 'n', 'o', 'p'],
  ...['r', 's', 't', 'u', 'f', 'kh', 'ts', 'ch', 'sh', 'shch', '', 'y', '', 'e', 'yu', 'ya'],
];

/** The first letter {@link CYRILLIC} gives. */
const CYRILLIC_START = 0x0430;

/** The Latin of every letter that dropping its accent does not give. */
const LATIN: ReadonlyMap<string, string> = new Map([
  ...CYRILLIC.map((latin, at) => [String.fromCodePoint(CYRILLIC_START + at), latin] as const),
  ...Object.entries({
    '\u0451': 'e',
    '\u0454': 'ye',
    '\u0456': 'i',
    '\u0457': 'yi',
    '\u0491': 'g',
    '\u00df': 'ss',
    '\u0142': 'l',
    '\u00f8': 'o',
    '\u0111': 'd',
    '\u00e6': 'ae',
    '\u0153': 'oe',
    '\u0131': 'i',
    '\u2019': '',
    "'": '',
  }),
]);

/** The letters only Ukrainian has, which tell its names from others in Cyrillic. */
const UKRAINIAN = /[\u0454\u0456\u0457\u0491]/u;

/** The letters a Ukrainian name reads differently. */
const UKRAINIAN_LATIN: ReadonlyMap<string, string> = new Map([
  ['\u0433', 'h'],
  ['\u0438', 'y'],
]);

/** The addresses kept for Vikha itself and for what a domain's own services are called; never given to a workspace. */
const RESERVED: ReadonlySet<string> = new Set(
  [
    'www app api mcp admin root vikha codestreamly local localhost internal',
    'auth oauth sso login signin sign-in signup sign-up account accounts id',
    'mail email smtp imap pop mx ftp ssh vpn dns ns ns1 ns2',
    'autoconfig autodiscover wpad isatap postmaster hostmaster webmaster abuse security',
    'static assets cdn docs help support status health blog',
    'billing pay dashboard updates updater dev test stage staging beta',
  ].flatMap((kept) => kept.split(' ')),
);

/** The start of a label that encodes letters of another script (RFC 5890), which a browser may show as another name. */
const ENCODED = 'xn--';

/** The address given is taken by another workspace, or kept for Vikha itself: which of the two is never told. */
export class AddressTakenError extends Error {
  /** The error's name, as reports show it. */
  override readonly name = 'AddressTakenError';

  /** With the reason a person reads. */
  constructor() {
    super('This address is not available: choose another');
  }
}

/** Whether the text may be a workspace's address. */
export function isAddress(text: string): boolean {
  return SHAPE.test(text) && /[a-z]/u.test(text);
}

/** Whether the address is kept for Vikha itself. */
export function isReserved(address: string): boolean {
  return RESERVED.has(address) || address.startsWith(ENCODED);
}

/**
 * The address a person gave, checked.
 *
 * @throws RefusedError when it may not be one; AddressTakenError when it is kept for Vikha itself.
 */
export function givenAddress(text: string): string {
  if (!isAddress(text)) {
    throw new RefusedError(
      `An address is 1 to ${String(LIMIT)} lowercase Latin letters, digits and dashes, with a letter in it and no dash at an end`,
    );
  }
  if (isReserved(text)) throw new AddressTakenError();
  return text;
}

/** The first `limit` characters with no dash at either end. */
function cut(text: string, limit: number): string {
  return text.slice(0, limit).replace(/^-|-$/gu, '');
}

/**
 * The address made from a name, as the page suggests it: Cyrillic letters as Latin ones, accents dropped, everything
 * else a dash; empty, or with no letter, when the name has no Latin letter to give.
 */
export function addressFrom(name: string): string {
  const low = name.toLowerCase().normalize('NFC');
  const own = UKRAINIAN.test(low) ? UKRAINIAN_LATIN : LATIN;
  const latin = Array.from(low, (letter) => own.get(letter) ?? LATIN.get(letter) ?? letter).join('');
  const plain = latin.normalize('NFD').replace(/[\u0300-\u036f]/gu, '');
  return cut(plain.replace(/[^a-z0-9]+/gu, '-'), LIMIT);
}

/** What a workspace made with no address of its own may get: the address of its name, else its stem and a number. */
interface AddressChoice {
  readonly first: string;
  /** What the number follows, after a dash. */
  readonly stem: string;
}

/** The start of the address a number may follow, with a letter in it whatever the address holds. */
function stemOf(address: string): string {
  const stem = cut(address, STEM_LIMIT);
  return isAddress(stem) ? stem : cut(`${NAMELESS}-${address}`, STEM_LIMIT);
}

/** The addresses a workspace with this name may get when nobody gave it one. */
export function addressChoice(name: string): AddressChoice {
  const made = addressFrom(name);
  const first = isAddress(made) ? made : stemOf(made);
  return { first, stem: stemOf(first) };
}

/** The first of the choice that is neither among the taken ones nor kept for Vikha: the name's own, `-2`, `-3`... */
export function freeAddress({ first, stem }: AddressChoice, taken: ReadonlySet<string>): string {
  let address = first;
  for (let number = 2; taken.has(address) || isReserved(address); number += 1) address = `${stem}-${String(number)}`;
  return address;
}
