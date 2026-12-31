// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The switcher's factories of `test/switching.ts` (#245): each one's defaults written out, a fresh object on every
 * call, an override that changes only its field, and a kept sign-in passing the switcher's rules as a browser's does.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { enteredWith } from '../../src/application/switcher.ts';
import { makeSignedIn } from '../signingIn.ts';
import { makeAskedWorkspace, makeEntered, makeHeldSignIn, makeKeptSignIn, makeMembership } from '../switching.ts';

test('a workspace entered is Acme, and a membership is Dana owning it', () => {
  assert.deepEqual(
    [makeEntered(), makeMembership(), makeMembership({ role: 'member' })],
    [
      { id: 'acme-1', name: 'Acme' },
      { id: 'acme-1', name: 'Acme', address: 'acme', logo: null, role: 'owner' },
      { id: 'acme-1', name: 'Acme', address: 'acme', logo: null, role: 'member' },
    ],
  );
});

test("a held sign-in is Dana's live account with Acme, and an override changes only its field", () => {
  assert.deepEqual(
    [makeHeldSignIn(), makeHeldSignIn({ person: null })],
    [
      { person: makeSignedIn(), email: 'dana@acme.example', name: null, entered: [{ id: 'acme-1', name: 'Acme' }] },
      { person: null, email: 'dana@acme.example', name: null, entered: [{ id: 'acme-1', name: 'Acme' }] },
    ],
  );
});

test('a kept sign-in is the name Dana with Acme, fresh on every call, and the switcher takes it as a browser keeps it', () => {
  const kept = makeKeptSignIn();
  assert.deepEqual(
    [kept, kept === makeKeptSignIn(), enteredWith([kept], kept, null)],
    [
      {
        slot: 'n-dana',
        at: 0,
        way: { kind: 'name', name: 'Dana', mark: 'hMua9OeYWx34Q7D2D4G24tBbaGs2gJ2PLGVIfQxRgbQ' },
        entered: [{ id: 'acme-1', name: 'Acme' }],
      },
      false,
      { kept: [kept], dropped: [] },
    ],
  );
});

test('a workspace asked for is Studio, empty, with no address chosen, and an override changes only its field', () => {
  assert.deepEqual(
    [makeAskedWorkspace(), makeAskedWorkspace({ start: 'example' })],
    [
      { name: 'Studio', address: null, start: 'empty' },
      { name: 'Studio', address: null, start: 'example' },
    ],
  );
});
