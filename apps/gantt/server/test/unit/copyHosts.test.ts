// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The host names a copy answers (#385): its own, and one label under a name whose pattern its settings list. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { isReturn, returnAddresses } from '../../src/domain/copyAddress.ts';
import { CopyHosts } from '../../src/domain/copyHosts.ts';

/** A copy that gives every name under `vikha.local` to its workspaces, and also answers `old.vikha.local` itself. */
function makeHosts(): CopyHosts {
  return new CopyHosts(['localhost', '127.0.0.1', 'vikha.local', '*.vikha.local', 'old.vikha.local']);
}

test('AC1: a name under the copy’s own is a workspace’s address, and the copy’s own is none', () => {
  const hosts = makeHosts();
  assert.deepEqual(
    ['vikha.local', 'acme.vikha.local', 'acme-2.vikha.local'].map((host) => [hosts.has(host), hosts.placeOf(host)]),
    [
      [true, { base: 'vikha.local', address: null }],
      [true, { base: 'vikha.local', address: 'acme' }],
      [true, { base: 'vikha.local', address: 'acme-2' }],
    ],
  );
});

test('AC6: a name the copy lists itself, and its machine’s own, have no workspaces’ names and are answered', () => {
  const hosts = makeHosts();
  assert.deepEqual(
    ['old.vikha.local', 'localhost', '127.0.0.1'].map((host) => [hosts.has(host), hosts.placeOf(host)]),
    [
      [true, null],
      [true, null],
      [true, null],
    ],
  );
});

test('a host neither listed nor one label under a listed pattern stays refused', () => {
  const hosts = makeHosts();
  const refused = [
    ...['', 'evil.example', 'local', '.vikha.local', '-a.vikha.local', '42.vikha.local', 'a.b.vikha.local'],
    ...[
      'acmevikha.local',
      'acme.vikha.local.evil.example',
      'vikha.local.evil.example',
      '*.vikha.local',
      'acme.localhost',
    ],
  ];
  assert.deepEqual(
    refused.filter((host) => hosts.has(host)),
    [],
  );
});

test('AC6: without the pattern, or with one for a name the copy does not answer or of one label, no workspace has a name', () => {
  const copies = [['vikha.local'], ['vikha.local', '*.acme.example'], ['localhost', '*.localhost']];
  const asked = ['acme.vikha.local', 'acme.acme.example', 'acme.localhost', 'vikha.local', 'localhost'];
  assert.deepEqual(
    copies.map((listed) => asked.map((host) => new CopyHosts(listed).placeOf(host))),
    copies.map(() => asked.map(() => null)),
  );
});

test('a name of the copy’s own gives none where no pattern does, unless it lies under a name whose pattern is listed', () => {
  const beside = ['old.vikha.local', '42.vikha.local', 'a.b.vikha.local', 'myvikha.local'];
  const copies = [
    ['localhost', 'vikha.local', 'old.vikha.local'],
    ['localhost', 'vikha.local', '*.vikha.local', ...beside],
    ['localhost', '*.localhost', 'plan.acme.example', '*.lumen.example'],
  ];
  const asked = [
    ...['localhost', 'vikha.local', 'acme.vikha.local', 'old.vikha.local', '42.vikha.local', 'a.b.vikha.local'],
    ...['c.d.vikha.local', 'myvikha.local', 'plan.acme.example', 'acme.plan.acme.example', 'evil.example', ''],
  ];
  assert.deepEqual(
    copies.map((listed) => asked.filter((host) => new CopyHosts(listed).givesNone(host))),
    [
      ['localhost', 'vikha.local', 'old.vikha.local'],
      ['localhost', 'myvikha.local'],
      ['localhost', 'plan.acme.example'],
    ],
  );
});

test('the listed names a host is or lies under are those it may write a cookie for, whatever else it ends with', () => {
  const hosts = new CopyHosts(['localhost', 'acme.example', 'plan.acme.example', 'x.plan.acme.example', 'n.example']);
  const asked = ['x.plan.acme.example', 'plan.acme.example', 'acme.example', 'plan.example', 'localhost', ''];
  assert.deepEqual(
    asked.map((host) => hosts.namesOver(host)),
    [
      ['acme.example', 'plan.acme.example', 'x.plan.acme.example'],
      ['acme.example', 'plan.acme.example'],
      ['acme.example'],
      [],
      ['localhost'],
      [],
    ],
  );
});

test('AC3: a sign-in’s answer may go on to a workspace’s address, over https at its usual port, and nowhere else', () => {
  const addresses = returnAddresses(['*.vikha.local', 'vikha.local'], '63300');
  const asked = [
    ...['https://acme.vikha.local/auth/back', 'https://vikha.local/auth/back', 'http://127.0.0.1:63300/auth/back'],
    ...['http://acme.vikha.local/auth/back', 'https://acme.vikha.local:8443/auth/back', 'https://acme.vikha.local/'],
    ...['https://a.b.vikha.local/auth/back', 'https://acme.evil.example/auth/back', 'https://*.vikha.local/auth/back'],
    ...['https://evil.example/https://acme.vikha.local/auth/back', 'acme.vikha.local', ''],
  ];
  assert.deepEqual(
    asked.filter((address) => isReturn(addresses, address)),
    asked.slice(0, 3),
  );
});

test('AC6: a pattern is never the address registered at the provider', () => {
  assert.equal(
    returnAddresses(['*.plan.acme.example', 'plan.acme.example'], '80').registered,
    'https://plan.acme.example/auth/back',
  );
});
