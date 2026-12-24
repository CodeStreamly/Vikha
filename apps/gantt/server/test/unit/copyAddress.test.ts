// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Where a copy is: which of its names never leave its machine, and the addresses a sign-in's answer may come to. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { isReturn, returnAddresses } from '../../src/domain/copyAddress.ts';
import { CopyHosts } from '../../src/domain/copyHosts.ts';

test('a copy on its own machine registers 127.0.0.1 at its port, and is also opened as localhost and by its names', () => {
  assert.deepEqual(returnAddresses(['vikha-team.local', 'plan.test'], '63300'), {
    registered: 'http://127.0.0.1:63300/auth/back',
    own: [
      'http://127.0.0.1:63300/auth/back',
      'http://localhost:63300/auth/back',
      'https://vikha-team.local/auth/back',
      'https://plan.test/auth/back',
    ],
    hosts: new CopyHosts(['vikha-team.local', 'plan.test']),
  });
});

test('a copy on the internet registers the first of its names that is public, over https', () => {
  const { registered, own } = returnAddresses(['vikha.local', 'plan.acme.example', 'acme.example'], '8080');
  assert.deepEqual([registered, own.length], ['https://plan.acme.example/auth/back', 5]);
});

test('a copy with no name of its own at the usual port is written as a browser writes it, without the port', () => {
  assert.deepEqual(returnAddresses([], '80'), {
    registered: 'http://127.0.0.1/auth/back',
    own: ['http://127.0.0.1/auth/back', 'http://localhost/auth/back'],
    hosts: new CopyHosts([]),
  });
});

test('#427: an answer may go on to a sign-in or to a calendar being connected, at an address of the copy alone', () => {
  const addresses = returnAddresses(['vikha.local', '*.vikha.local'], '63300');
  const own = [
    ...['https://vikha.local/auth/back', 'https://vikha.local/auth/calendar', 'https://acme.vikha.local/auth/calendar'],
    'http://127.0.0.1:63300/auth/calendar',
  ];
  const others = [
    ...['https://evil.example/auth/calendar', 'http://vikha.local/auth/calendar', 'https://vikha.local/auth/other'],
    ...['https://vikha.local/auth/calendar?next=x', 'https://vikha.local:8443/auth/calendar', '/auth/calendar', ''],
  ];
  assert.deepEqual(
    [own.map((address) => isReturn(addresses, address)), others.filter((address) => isReturn(addresses, address))],
    [[true, true, true, true], []],
  );
});
