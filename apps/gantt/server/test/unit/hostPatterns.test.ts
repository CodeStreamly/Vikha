// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Which listed patterns give a copy's workspaces host names (#683): under a public name only where the copy's operator
 * says so, by the rule and by the environment (`WORKSPACE_ADDRESSES`).
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { hostsOf } from '../../src/copySignIn.ts';
import { hostsWithin } from '../../src/domain/hostPatterns.ts';

/** A copy's own names, a public one among them, each with its pattern. */
const MIXED = ['*.plan.acme.example', 'plan.acme.example', 'vikha.local', '*.vikha.local', 'old.acme.example'];

/** What is left of {@link MIXED} where only local patterns count. */
const MIXED_LOCAL = ['plan.acme.example', 'vikha.local', '*.vikha.local', 'old.acme.example'];

for (const [listed, kept] of [
  [['*.vikha.local'], ['*.vikha.local']],
  [['*.plan.localhost'], ['*.plan.localhost']],
  [['*.acme.test'], ['*.acme.test']],
  [['*.plan.acme.example'], []],
  [['*.vikha.local.evil.example'], []],
  [['*.vikhalocal'], []],
  [['*.local'], []],
  [['*.'], []],
  [[], []],
  [MIXED, MIXED_LOCAL],
] as const) {
  test(`where only local patterns count, [${listed.join(', ')}] is [${kept.join(', ')}]`, () => {
    assert.deepEqual(hostsWithin(listed, 'local'), kept);
  });
}

test('where all patterns count, every name and pattern stays as listed', () => {
  assert.deepEqual(hostsWithin(MIXED, 'all'), MIXED);
});

test('the environment counts every pattern when it says all, nothing or an empty word, and local ones when it says local', () => {
  const env = { ALLOWED_HOSTS: ' *.Plan.Acme.example,plan.acme.example,vikha.local,*.vikha.local ,old.acme.example,' };
  const said = [{ WORKSPACE_ADDRESSES: 'all' }, {}, { WORKSPACE_ADDRESSES: '' }, { WORKSPACE_ADDRESSES: 'local' }];
  assert.deepEqual(
    said.map((given) => hostsOf({ ...env, ...given })),
    [MIXED, MIXED, MIXED, MIXED_LOCAL],
  );
});

test('a word the environment’s setting does not know is refused, with the setting and its two words named', () => {
  assert.throws(
    () => hostsOf({ ALLOWED_HOSTS: 'vikha.local', WORKSPACE_ADDRESSES: 'public' }),
    /^RangeError: WORKSPACE_ADDRESSES is local or all, not public$/u,
  );
});
