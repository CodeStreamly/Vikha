// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Who has just signed out (#735), carried over the page's own load to the sign-in in this tab, and said there once.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { signedOutProps, signingInAgain, takeSignedOut } from '../../../src/presentation/signedOut.ts';

/** A tab that keeps what it is given as text, as its browser does over a load; `kept` is what it holds already. */
function makeTab(kept = new Map<string, string>()) {
  const sessionStorage = {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: unknown) => void kept.set(key, String(value)),
    removeItem: (key: string) => void kept.delete(key),
  };
  return { sessionStorage };
}

void test('who signed out is kept before the page loads again, and taken once', () => {
  const [tab, seen] = [makeTab(), [] as (string | null)[]];
  signingInAgain(tab, () => void seen.push('reload', takeSignedOut(tab)))('Acme');
  assert.deepEqual([seen, takeSignedOut(tab)], [['reload', 'Acme'], null]);
});

void test('who signed out is kept under a name of its own, beside what else the tab keeps', () => {
  const kept = new Map([['another', 'part of the page']]);
  signingInAgain(makeTab(kept), () => undefined)('Acme');
  assert.deepEqual(
    [...kept],
    [
      ['another', 'part of the page'],
      ['vikha.signedOut', 'Acme'],
    ],
  );
});

void test('with nobody to name the page loads again all the same, and says nothing', () => {
  const [tab, seen] = [makeTab(), [] as string[]];
  signingInAgain(tab, () => void seen.push('reload'))(null);
  assert.deepEqual([seen, takeSignedOut(tab)], [['reload'], null]);
});

void test('the sign-in is told who signed out, and is given nothing when nobody has', () => {
  assert.deepEqual(
    [signedOutProps('Acme'), signedOutProps(null), signedOutProps(undefined)],
    [{ signedOut: 'Acme' }, {}, {}],
  );
});
