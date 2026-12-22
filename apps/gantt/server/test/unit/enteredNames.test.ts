// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The name a copy on its own machine is entered by (#379): one person whatever its case or spacing, known by an
 * address of its own under `.localhost`, the same on every start and never another name's.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { makeSignedIn } from '../signingIn.ts';
import { mailboxOf, nameEmail, nameKey } from '../../src/domain/enteredNames.ts';

test('a name is one person whatever its case and spacing', () => {
  assert.deepEqual(
    [nameKey('  Ola   Berg '), nameKey('OLA BERG'), nameKey('Ola\tBerg'), nameKey('Dana')],
    ['ola berg', 'ola berg', 'ola berg', 'dana'],
  );
});

test('a name is known by a readable address under .localhost, the same for its every spelling', () => {
  const email = nameEmail('Ola Berg');
  assert.deepEqual(
    [/^ola-berg-[0-9a-f]{16}@vikha\.localhost$/u.test(email), nameEmail(' ola  berg'), email === email.toLowerCase()],
    [true, email, true],
  );
});

test('#377: an address the copy made for a name is nobody’s to be told; a real one is, even one that only ends alike', () => {
  const { email } = makeSignedIn();
  const alike = nameEmail('Ola').replace('@', '@old-');
  assert.deepEqual([nameEmail('Ola'), email, alike].map(mailboxOf), [null, email, alike]);
});

test('two names that read alike still get addresses of their own', () => {
  const names = ['Ola', 'Ola!', 'Olá', 'ola?', 'Dana', '\u041e\u043c\u0430\u0440', '\u5927\u6a4b', ''.padEnd(80, 'x')];
  const emails = names.map((name) => nameEmail(name));
  assert.deepEqual(
    [
      new Set(emails).size,
      emails[2]?.startsWith('ola-'),
      emails[5]?.startsWith('name-'),
      emails[7]?.split('@')[0]?.length,
    ],
    [names.length, true, true, 57],
  );
});

test('no name takes the address an older copy gave its one person', () => {
  assert.notEqual(nameEmail('owner'), 'owner@vikha.localhost');
});

test('AC2: a name is known by its letters and digits without accents, then 16 hex digits of its hash', () => {
  const names = [
    'Olá Berg',
    '--Ola--',
    'Ola & Dana',
    'Zoë-Ann',
    '\ufb01ne',
    ''.padEnd(45, 'ab') + '!!x',
    '!!!',
    'Omar 1400',
  ];
  assert.deepEqual(
    names.map((name) => nameEmail(name)),
    [
      'ola-berg-ccac932e6c3364d1@vikha.localhost',
      'ola-b9e7f90f7eaf3341@vikha.localhost',
      'ola-dana-4b46883c8d9e33b7@vikha.localhost',
      'zoe-ann-10a4d3c089c87b65@vikha.localhost',
      'fine-a4e57b906e75ced9@vikha.localhost',
      'abababababababababababababababababababab-a9d04bad5d2ec47a@vikha.localhost',
      'name-bbe43c17ca866be2@vikha.localhost',
      'omar-1400-087da18f46fc64d7@vikha.localhost',
    ],
  );
});
