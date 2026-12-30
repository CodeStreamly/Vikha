// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What a kept sign-in's cookie may hold: the longest of each part taken, nothing beside them, and how it is written. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { KeptSignIn } from '../../src/application/switcher.ts';
import { droppedLine, signInLine, signInsIn } from '../../src/interface/signInCookies.ts';
import { long } from '../bounds.ts';
import { makeEntered, makeKeptSignIn, makeNameWay } from '../switching.ts';

/** A slot as a browser keeps it. */
const SLOT = 'n0123456789abcdef0123';

/** Whether a cookie that holds each of these is read as a sign-in. */
const readable = (values: readonly unknown[]): boolean[] =>
  values.map((value) => {
    const kept = Buffer.from(JSON.stringify(value)).toString('base64url');
    return signInsIn(`vikha_in_${SLOT}=${kept}`).length === 1;
  });

/** What a cookie holds of a name typed, or of another way in. */
const held = (way: object = {}, entered: readonly object[] = []): object => ({
  way: { ...makeNameWay(), ...way },
  entered,
});

/** What a cookie holds of an account signed in with. */
const account = (session: object = {}, over: object = {}): object => ({
  way: { kind: 'account', session: { access: 'access-1', refresh: 'refresh-1', ...session }, email: '', ...over },
  entered: [],
});

test('a name of 200 letters and a mark of 64 are read, and none a letter longer or empty', () => {
  assert.deepEqual(
    [
      readable([held(), held({ name: long(200), mark: long(64) })]),
      readable([held({ name: long(201) }), held({ mark: long(65) }), held({ name: '' }), held({ mark: '' })]),
    ],
    [
      [true, true],
      [false, false, false, false],
    ],
  );
});

test('an account’s two tokens of 4096 and 1024 letters and its address of 320 are read, and none longer or empty', () => {
  const longest = account({ access: long(4096), refresh: long(1024) }, { email: long(320) });
  assert.deepEqual(
    [
      readable([account(), longest]),
      readable([account({ access: long(4097) }), account({ refresh: long(1025) }), account({}, { email: long(321) })]),
      readable([account({ access: '' }), account({ refresh: '' })]),
    ],
    [
      [true, true],
      [false, false, false],
      [false, false],
    ],
  );
});

test('fifty workspaces entered are read, each with an id of 64 letters and a name of 200, and no more', () => {
  const many = (count: number): object[] => Array.from({ length: count }, () => makeEntered());
  const longest = makeEntered({ id: long(64), name: long(200) });
  const over = [makeEntered({ id: long(65) }), makeEntered({ name: long(201) }), { id: 'acme-1' }, { name: 'Acme' }];
  assert.deepEqual(
    [
      readable([held({}, many(50)), held({}, [longest])]),
      readable([held({}, many(51)), ...over.map((one) => held({}, [one]))]),
    ],
    [
      [true, true],
      [false, false, false, false, false],
    ],
  );
});

test('a cookie with anything beside what a sign-in is, or of a way there is not, is no sign-in', () => {
  const beside = [
    { ...held(), role: 'owner' },
    held({ role: 'owner' }),
    account({ role: 'owner' }),
    account({}, { role: 'owner' }),
    held({}, [{ ...makeEntered(), role: 'owner' }]),
  ];
  assert.deepEqual(readable([...beside, held({ kind: 'key' }), { way: makeNameWay() }, { entered: [] }]), [
    false,
    false,
    false,
    false,
    false,
    false,
    false,
    false,
  ]);
});

test('a sign-in is kept for the whole site, closed to scripts, thirty days from now; dropped, it is empty and past at once', () => {
  const signIn = makeKeptSignIn({ slot: SLOT, at: 7 });
  const attributes = signInLine(signIn).split('; ').slice(1);
  assert.deepEqual(
    [attributes, droppedLine(signIn)],
    [
      ['Path=/', 'Max-Age=2592000', 'HttpOnly', 'Secure', 'SameSite=Lax'],
      `vikha_in_${SLOT}_7=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`,
    ],
  );
});

test('a line longer than told forgets the workspaces entered first, one by one, and never the open one', () => {
  const entered = ['a', 'b', 'c'].map((id) => makeEntered({ id }));
  const signIn: KeptSignIn = makeKeptSignIn({ slot: SLOT, entered });
  const whole = signInLine(signIn).length;
  const left = (open: string | undefined, longest: number): string[] =>
    signInsIn(signInLine(signIn, open, longest)).flatMap((one) => one.entered.map(({ id }) => id));
  assert.deepEqual(
    [left('a', whole), left(undefined, whole - 1), left('a', whole - 1), left('a', 1), left(undefined, 1)],
    [['a', 'b', 'c'], ['b', 'c'], ['a', 'c'], ['a'], []],
  );
});
