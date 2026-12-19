// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * How a person reaches Vikha's developers: the one record «Help and feedback» and «About Vikha» read.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FEEDBACK } from '../../../src/domain/feedback.ts';

void test('AC1: problems and ideas go to the public repository, the docs to their site, a security hole to its address', () => {
  assert.deepEqual(FEEDBACK, {
    repo: 'https://github.com/CodeStreamly/Vikha',
    docs: 'https://docs.vikha.codestreamly.com',
    securityEmail: 'info@codestreamly.com',
  });
});
