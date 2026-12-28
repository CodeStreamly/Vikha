// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What a sign-in tells of itself in the address it ends on: read as a fixed kind with its account, and left out of the page. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pageAt, strangerIn } from '../../../src/application/signInPage.ts';
import { makeEmail } from '../../fixtures.ts';

/** The query a sign-in refused so ends with, for Ola's account. */
function refusedAs(why: string): string {
  return `?state=1&signIn=No&signInWhy=${why}&signInAccount=${encodeURIComponent(makeEmail('ola'))}`;
}

void test('AC1: an account in no team is read from the address by its fixed kind; any other end names none', () => {
  const read = [refusedAs('not-a-member'), refusedAs('cancelled'), '?signIn=No', '?signInWhy=not-a-member'];
  assert.deepEqual(read.map(strangerIn), [makeEmail('ola'), null, null, null]);
});

void test('AC1: the page is without all that a sign-in told of itself, and keeps an invitation’s own words', () => {
  const kept = [refusedAs('not-a-member'), '?reason=over&account=ola&signIn=No'].map((search) => pageAt('/', search));
  assert.deepEqual(kept, ['/?state=1', '/?reason=over&account=ola']);
});
