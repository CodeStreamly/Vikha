// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A workspace's own part of its address: made from a name as the page makes it, what it may hold, which are kept for
 * Vikha itself, and the one a workspace gets when nobody gave it any.
 *
 * @remarks
 * Letters outside ASCII are written by their code points. The first names and addresses are the design system's own
 * cases, so the server and the page agree on them.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import {
  addressChoice,
  addressFrom,
  AddressTakenError,
  freeAddress,
  givenAddress,
  isAddress,
  isReserved,
} from '../../src/domain/workspaceAddress.ts';

/** The address a workspace with this name gets beside these. */
function got(name: string, ...taken: string[]): string {
  return freeAddress(addressChoice(name), new Set(taken));
}

test.each([
  ['Lumen Works', 'lumen-works'],
  ['  Acme, Inc. ', 'acme-inc'],
  ['\u0421\u0442\u0443\u0434\u0438\u044f \u0429\u0443\u043a\u0430', 'studiya-shchuka'],
  ['\u041a\u0438\u0457\u0432 \u0456 \u0413\u0430\u0439', 'kyyiv-i-hay'],
  ['\u0419\u043e\u0434', 'yod'],
  ['\u0141\u00f3d\u017a Caf\u00e9', 'lodz-cafe'],
  ['Stra\u00dfe & S\u00f6hne', 'strasse-sohne'],
  ['O\u2019Neil', 'oneil'],
  ["O'Neil", 'oneil'],
  [
    '\u0430\u0431\u0432\u0433\u0434\u0435\u0436\u0437\u0438\u0439\u043a\u043b\u043c\u043d\u043e\u043f',
    'abvgdezhziyklmnop',
  ],
  [
    '\u0440\u0441\u0442\u0443\u0444\u0445\u0446\u0447\u0448\u0449\u044a\u044b\u044c\u044d\u044e\u044f',
    'rstufkhtschshshchyeyuya',
  ],
  ['\u0401\u0436', 'ezh'],
  ['\u0404\u0432\u0430 \u0490\u0430\u0432\u0430', 'yeva-gava'],
  ['\u0490\u0440\u0443\u043d\u0442 \u0433', 'grunt-h'],
  ['\u0407\u0436\u0430\u043a \u0438', 'yizhak-y'],
  ['\u0407\u0436\u0430\u043a', 'yizhak'],
  ['\u0110or\u0111e Bj\u00f8rn \u00c6sir \u0152uvre \u0131\u015f\u0131k', 'dorde-bjorn-aesir-oeuvre-isik'],
  ['Cafe\u0301 x', 'cafe-x'],
  ['\u6f22\u5b57', ''],
  ['---', ''],
  ['', ''],
  ['2026', '2026'],
  [`${'a'.repeat(62)} ${'b'.repeat(18)}`, 'a'.repeat(62)],
  ['a'.repeat(70), 'a'.repeat(63)],
])('AC6: the address made from the name %j is %j', (name, address) => {
  assert.equal(addressFrom(name), address);
});

test.each([
  ['', false],
  ['Acme', false],
  ['a b', false],
  ['a_b', false],
  ['\u0430\u043a\u043c\u0435', false],
  ['2026', false],
  ['-acme', false],
  ['acme-', false],
  ['-', false],
  ['acme\n', false],
  ['a'.repeat(64), false],
  ['a'.repeat(63), true],
  ['a', true],
  ['ab', true],
  ['7a', true],
  ['acme-2', true],
])('whether %j may be an address: %j', (address, isOne) => {
  assert.equal(isAddress(address), isOne);
});

test("Vikha's own addresses and encoded names are kept, and a name that only begins like one is not", () => {
  const asked = ['www', 'api', 'admin', 'sign-in', 'mail', 'wpad', 'status', 'staging', 'xn--acme', 'apiary', 'demo'];
  assert.deepEqual(asked.filter(isReserved), asked.slice(0, 9));
});

test("the name of Vikha's maker is an address like any other, and Vikha's own name stays kept", () => {
  assert.equal(givenAddress('codestreamly'), 'codestreamly');
  assert.deepEqual(['codestreamly', 'vikha'].map(isReserved), [false, true]);
});

test('an address given is taken as it is, one that may not be an address is refused, a kept one is told as taken', () => {
  const rule =
    'An address is 1 to 63 lowercase Latin letters, digits and dashes, with a letter in it and no dash at an end';
  assert.equal(givenAddress('lumen-works'), 'lumen-works');
  assert.throws(() => givenAddress('Lumen'), { name: 'RefusedError', message: rule });
  assert.throws(() => givenAddress('admin'), {
    name: 'AddressTakenError',
    message: 'This address is not available: choose another',
  });
  assert.throws(() => givenAddress('admin'), AddressTakenError);
});

test('AC6: equal names get numbers from the second on, the first free one', () => {
  assert.deepEqual(
    [got('Acme'), got('Acme', 'acme'), got('Acme', 'acme', 'acme-2'), got('Acme', 'acme', 'acme-3')],
    ['acme', 'acme-2', 'acme-3', 'acme-2'],
  );
});

test('AC6: a name kept for Vikha, one with no Latin letter and one of digits each get a valid address', () => {
  assert.deepEqual(
    [got('Admin'), got('\u6f22\u5b57'), got('\u6f22\u5b57', 'workspace'), got('2026'), got('2026', 'workspace-2026')],
    ['admin-2', 'workspace', 'workspace-2', 'workspace-2026', 'workspace-2026-2'],
  );
});

test('AC6: a number after a long address stays within its length, with a letter and no double dash', () => {
  const [long, dashed] = ['a'.repeat(63), `${'b'.repeat(56)}-cdefg`];
  const digits = `${'1'.repeat(60)}abc`;
  assert.deepEqual(
    [got(long, long), got(dashed, dashed), got(digits), got(digits, digits), got('9'.repeat(63))],
    [
      `${'a'.repeat(57)}-2`,
      `${'b'.repeat(56)}-2`,
      digits,
      `workspace-${'1'.repeat(47)}-2`,
      `workspace-${'9'.repeat(47)}`,
    ],
  );
});
