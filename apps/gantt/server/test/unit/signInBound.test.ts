// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * How many sign-ins a browser keeps: eight, in 7 KiB of cookies, the oldest going first and one in use never; and the
 * cookie each is kept in, as its name and its value are read back.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { KeptSignIn } from '../../src/application/switcher.ts';
import { byNewest, pastBound } from '../../src/interface/signInBound.ts';
import { roomOf, signInLine, signInsIn } from '../../src/interface/signInCookies.ts';
import { keptCookie, makeKeptSignIn } from '../switching.ts';

/** The second it is now. */
const NOW = 1_800_000_000;

/** Sign-ins made at these seconds, each in the slot named by its second and place. */
function makeMadeAt(...seconds: readonly number[]): KeptSignIn[] {
  return seconds.map((at, place) => makeKeptSignIn({ slot: `${String(at)}-${String(place)}`, at }));
}

/** The seconds the sign-ins past the bound were made at, each taking this room, those made at `inUse` in use. */
function past(seconds: readonly number[], room: number, inUse: readonly number[] = []): number[] {
  const over = pastBound(makeMadeAt(...seconds), {
    now: NOW,
    roomOf: () => room,
    isInUse: ({ at }) => inUse.includes(at),
  });
  return over.map(({ at }) => at);
}

test('sign-ins go from the last made; one of a second still to come is the oldest, and those of one second go by slot', () => {
  const order = byNewest(makeMadeAt(5, NOW + 1, NOW, 0, 5, 7), NOW).map(({ slot }) => slot);
  assert.deepEqual(order, ['1800000000-2', '7-5', '5-0', '5-4', '0-3', '1800000001-1']);
});

test('eight sign-ins are within the bound; of ten the two oldest are past it, the oldest first', () => {
  assert.deepEqual([past([8, 7, 6, 5, 4, 3, 2, 1], 10), past([9, 1, 8, 7, 6, 2, 5, 4, 3, 10], 10)], [[], [1, 2]]);
});

test('cookies that take 7 KiB together are within the bound, and one byte more in each puts the oldest past it', () => {
  assert.deepEqual([past([1, 2], 3584), past([1, 2], 3585)], [[], [1]]);
});

test('a sign-in in use is never past the bound: the oldest of the others goes in its place, by number and by room', () => {
  assert.deepEqual(
    [past([1, 2, 3, 4, 5, 6, 7, 8, 9], 10, [1]), past([1, 2, 3], 3584, [1]), past([1, 2], 9000, [1, 2])],
    [[2], [2], []],
  );
});

test('a cookie takes the room of its name, its value and what parts it from the next', () => {
  const [name, value] = keptCookie(makeKeptSignIn({ at: NOW }));
  assert.deepEqual([name, roomOf(makeKeptSignIn({ at: NOW })), value.length], ['vikha_in_n-dana_1800000000', 205, 176]);
});

test('a sign-in is read back with its second, or none told; a name of another shape is no sign-in', () => {
  const slot = 'n0123456789abcdef0123';
  const value = keptCookie(makeKeptSignIn())[1];
  const names = [slot, `${slot}_1800000000`, `${slot}_0`, `${slot}_-5`, `${slot}_123456789012`, `${slot}_1x`];
  const read = signInsIn(names.map((name) => `vikha_in_${name}=${value}`).join('; '));
  assert.deepEqual(read, [makeKeptSignIn({ slot, at: 0 }), makeKeptSignIn({ slot, at: NOW })]);
});

test('of two cookies with one name the first holds, even when it is no sign-in', () => {
  const kept = makeKeptSignIn({ slot: 'n0123456789abcdef0123' });
  const [name, value] = keptCookie(kept);
  const other = signInLine({ ...kept, entered: [] }).split(';')[0] ?? '';
  assert.deepEqual([signInsIn(`${name}=${value}; ${other}`), signInsIn(`${name}=; ${other}`)], [[kept], []]);
});
