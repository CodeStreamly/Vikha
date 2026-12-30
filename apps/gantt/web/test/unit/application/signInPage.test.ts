// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What a sign-in tells of itself in the address it ends on: read as a fixed kind with its account, and left out of the page. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pageAt, refusalIn, refusedAt, strangerIn } from '../../../src/application/signInPage.ts';
import { makeEmail } from '../../fixtures.ts';

/** The query a sign-in refused so ends with, for Ola's account. */
function refusedAs(why: string): string {
  return `?state=1&signIn=No&signInWhy=${why}&signInAccount=${encodeURIComponent(makeEmail('ola'))}`;
}

void test('AC1: an account in no team is read from the address by its fixed kind; any other end names none', () => {
  const read = [refusedAs('AccessDenied'), refusedAs('cancelled'), '?signIn=No', '?signInWhy=AccessDenied'];
  assert.deepEqual(read.map(strangerIn), [makeEmail('ola'), null, null, null]);
});

void test('#689: why a sign-in let nobody in is read as its fixed kind and its sentence, and told on as it was read', () => {
  const [named, unnamed] = [refusalIn(refusedAs('cancelled')), refusalIn('?signIn=No')];
  assert.deepEqual(
    [named, unnamed, refusalIn('?signInWhy=cancelled')],
    [{ kind: 'cancelled', message: 'No' }, { kind: null, message: 'No' }, null],
  );
  const told = [named, unnamed].map((why) => why && refusedAt('https://acme.vikha.local/?item=1#/tasks', why));
  const page = 'https://acme.vikha.local/?item=1&signIn=No';
  assert.deepEqual(told, [`${page}&signInWhy=cancelled#/tasks`, `${page}#/tasks`]);
});

/** The query the sign-in's own service comes back with by itself, when it no longer knows which page began the sign-in. */
function lostWith(code: string): string {
  return `?pick=1&error=invalid_request&error_code=${code}&error_description=OAuth+state+has+expired`;
}

void test('#689: a sign-in that took too long, so ended on the start by itself, ran out; any other end there did not work', () => {
  const lost = ['bad_oauth_state', 'unexpected_failure'].map(lostWith);
  assert.deepEqual(lost.map(refusalIn), [
    { kind: 'expired', message: 'bad_oauth_state' },
    { kind: 'Default', message: 'unexpected_failure' },
  ]);
  assert.deepEqual(
    lost.map((search) => pageAt('/', search)),
    ['/?pick=1', '/?pick=1'],
  );
});

void test('AC1: the page is without all that a sign-in told of itself, and keeps an invitation’s own words', () => {
  const kept = [refusedAs('AccessDenied'), '?reason=over&account=ola&signIn=No'].map((search) => pageAt('/', search));
  assert.deepEqual(kept, ['/?state=1', '/?reason=over&account=ola']);
});
