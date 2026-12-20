// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Entering a copy on its own machine by name: when the page asks for the name, the ways of signing in beside it,
 * whether the copy signs in at all, and entering (a refusal shown, not reported; any other failure reported).
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  enterAs,
  EntryRefusedError,
  mustSayWho,
  signInWays,
  signsIn,
  type WhoSource,
} from '../../../src/application/who.ts';
import { fakeNamedCall } from '../../calls.ts';
import { reporter } from '../../fixtures.ts';
import { makeSignedInPerson } from '../../signingIn.ts';

/** A server whose entering answers this (an Error is a rejection), keeping the names it was given. */
function whoSource(entered: Error | null = null): WhoSource & { names: string[] } {
  const { names, call } = fakeNamedCall(entered);
  return { names, enter: call };
}

void test('the page asks for the name only where the copy offers it and nobody is known yet', () => {
  assert.deepEqual(
    [
      mustSayWho({ person: null, ways: ['name'], names: [] }),
      mustSayWho({ person: null, ways: ['google', 'name'], names: [] }),
      mustSayWho({ person: makeSignedInPerson(), ways: ['name'], names: [] }),
      mustSayWho({ person: null, ways: ['google'], names: [] }),
      mustSayWho({ person: null, ways: [], names: [] }),
    ],
    [true, true, false, false, false],
  );
});

void test('the ways of signing in are those offered besides the name', () => {
  assert.deepEqual(
    [
      signInWays({ person: null, ways: ['google', 'name'], names: [] }),
      signInWays({ person: null, ways: ['name'], names: [] }),
    ],
    [['google'], []],
  );
});

void test('a copy signs in when it offers any way but the name', () => {
  assert.deepEqual(
    [
      signsIn({ person: null, ways: ['google', 'name'], names: [] }),
      signsIn({ person: null, ways: ['google'], names: [] }),
      signsIn({ person: null, ways: ['name'], names: [] }),
      signsIn({ person: null, ways: [], names: [] }),
    ],
    [true, true, false, false],
  );
});

void test('entering hands the name on and gives no reason once entered', async () => {
  const source = whoSource();
  assert.deepEqual([await enterAs(source, reporter(), 'Ola'), source.names], [null, ['Ola']]);
});

void test('a refusal gives its reason and is not reported', async () => {
  const heard = reporter();
  const reason = await enterAs(
    whoSource(new EntryRefusedError('Too small: expected string to have >=1 characters')),
    heard,
    ' ',
  );
  assert.deepEqual([reason, heard.reports], ['Too small: expected string to have >=1 characters', []]);
});

void test('any other failure is reported, and the person is told entering failed', async () => {
  const heard = reporter();
  const reason = await enterAs(whoSource(new Error('HTTP 500')), heard, 'Ola');
  assert.deepEqual([reason, heard.reports], ['Entering failed; try again', [['HTTP 500', { action: 'enter' }]]]);
});
