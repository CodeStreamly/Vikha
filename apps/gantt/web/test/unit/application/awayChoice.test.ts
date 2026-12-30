// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A choice left behind for a sign-in: the mark its page comes back with, where the page is when it is taken up, and what
 * is said of how the sign-in ended.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  backOf,
  chosenIn,
  landingOf,
  liveIn,
  markedPage,
  unmarked,
  wayFrom,
  type Arrival,
} from '../../../src/application/awayChoice.ts';
import { makeAway, makePlace } from '../../connecting.ts';
import { makeEmail } from '../../fixtures.ts';

/** Settings → Connections of Acme's chart, where the choice was made. */
const PAGE = '/#/gantt?settings=connections';

/** The account signed in. */
const EMAIL = makeEmail('dana');

/** The person signed in and back on that page, Acme open; `over` changes some of it. */
function makeArrival(over: Partial<Arrival> = {}): Arrival {
  return { page: PAGE, isInNone: false, hasSignedIn: true, stranger: null, email: EMAIL, workspace: 'acme-1', ...over };
}

/** How the sign-in of {@link makeArrival} ended. */
const CAME = { hasSignedIn: true, email: EMAIL, workspace: 'acme-1' };

void test('AC1: a page is marked at its end, after what it holds, and read back without the mark', () => {
  const pages = ['/connect?state=1', PAGE, '/#/gantt'];
  const marked = pages.map(markedPage);
  assert.deepEqual(marked, ['/connect?state=1&came=1', `${PAGE}&came=1`, '/#/gantt?came=1']);
  assert.deepEqual([...marked, '/#/gantt', '/?became=1'].map(unmarked), [
    ...pages.map((page) => ({ page, isMarked: true })),
    { page: '/#/gantt', isMarked: false },
    { page: '/?became=1', isMarked: false },
  ]);
});

void test('AC1: back on its page, in the workspace open then or one not told, the choice is taken up there', () => {
  const landed = [makeArrival(), makeArrival({ workspace: null })].map((at) => landingOf(makeAway(), at));
  assert.deepEqual(landed, [
    { came: CAME, isBack: true },
    { came: { ...CAME, workspace: null }, isBack: true },
  ]);
});

void test('AC1: a sign-in that opened another workspace, or ended with an account in none, goes back to where the choice was made', () => {
  const landed = [
    makeArrival({ workspace: 'lumen-1' }),
    makeArrival({ page: '/', workspace: null, isInNone: true }),
  ].map((at) => landingOf(makeAway(), at));
  assert.deepEqual(landed, [
    { came: { ...CAME, workspace: 'lumen-1' }, isBack: false },
    { came: { ...CAME, workspace: null }, isBack: false },
  ]);
  const consent = landingOf(makeAway({ client: null }), makeArrival({ page: '/', isInNone: true }));
  assert.equal(consent?.isBack, false);
});

void test('AC1: a person back on the copy’s start goes back with nobody signed in; on any other page the choice is let go', () => {
  const landed = [
    landingOf(makeAway(), makeArrival({ page: '/' })),
    landingOf(makeAway(), makeArrival({ page: '/#/people' })),
    landingOf(makeAway({ client: null, page: '/' }), makeArrival({ page: '/' })),
  ];
  assert.deepEqual(landed, [{ came: { hasSignedIn: false, email: null, workspace: null }, isBack: false }, null, null]);
});

void test('AC1: an account refused as in no team is the one that came back, wherever the page is and whoever is in there', () => {
  const [stranger, hasSignedIn] = [makeEmail('ola'), false];
  const landed = [
    makeArrival({ stranger, hasSignedIn }),
    makeArrival({ stranger, hasSignedIn, page: '/', isInNone: true }),
  ].map((at) => landingOf(makeAway(), at));
  const came = { hasSignedIn: true, email: stranger, workspace: null };
  assert.deepEqual(landed, [
    { came, isBack: true },
    { came, isBack: false },
  ]);
});

void test('AC1: a choice the page was led back to is taken up on its page with the end it came with, and nowhere else', () => {
  const away = makeAway({ came: { hasSignedIn: false, email: null, workspace: null } });
  assert.deepEqual(
    [landingOf(away, makeArrival({ workspace: 'lumen-1' })), landingOf(away, makeArrival({ page: '/' }))],
    [{ came: away.came, isBack: true }, null],
  );
});

void test('AC1: the workspace signed in to is said to be added, though another came with it; one with no sign-in or not there is not', () => {
  const [live, over] = [makePlace({ id: 'lumen-1' }), makePlace({ id: 'lumen-1', expired: true })];
  const nobody = { ...CAME, hasSignedIn: false };
  const others = [makePlace()];
  assert.deepEqual(
    [
      backOf(makeAway(), CAME, [makePlace(), makePlace({ id: 'pier-1' }), live]),
      backOf(makeAway(), nobody, [makePlace(), over]),
      backOf(makeAway(), CAME, [makePlace(), over]),
      backOf(makeAway(), CAME, others),
    ],
    [
      { id: 'lumen-1', ok: true },
      { id: 'lumen-1', ok: false },
      { id: 'lumen-1', ok: false, email: EMAIL, why: 'not-a-member' },
      { id: 'lumen-1', ok: false, email: EMAIL, why: 'not-a-member' },
    ],
  );
});

void test('AC1: a sign-in to a workspace not known here adds the one it opened, else the first a client may be let into', () => {
  const another = makeAway({ asked: null });
  const [closed, first, second] = [makePlace({ id: 'a', off: 'role' }), makePlace({ id: 'b' }), makePlace({ id: 'c' })];
  const [rows, opened] = [[makePlace(), closed, first, second], { ...CAME, workspace: 'c' }];
  assert.deepEqual(
    [
      backOf(another, opened, rows).id,
      backOf(another, CAME, rows).id,
      backOf(another, CAME, [makePlace(), closed]).id,
      backOf(another, CAME, [makePlace(), makePlace({ id: 'd', expired: true })]),
      backOf(another, { ...CAME, hasSignedIn: false }, [makePlace()]),
    ],
    ['c', 'b', 'a', { id: null, ok: false, email: EMAIL, why: 'not-a-member' }, { id: null, ok: false }],
  );
});

void test('AC1: what is left behind is the workspaces signed in to and the rights chosen, and nothing else of them', () => {
  const rows = [makePlace(), makePlace({ id: 'lumen-1', expired: true })];
  const chosen = [{ id: 'acme-1', rights: 'propose' as const, name: 'Acme' }];
  assert.deepEqual([liveIn(rows), chosenIn(chosen)], [['acme-1'], [{ id: 'acme-1', rights: 'propose' }]]);
});

void test('AC5: another workspace is signed in to by the first account’s way, none by name alone or from a page too long to come back to', () => {
  const pageOf = (length: number): string => `/${'a'.repeat(length - '/?came=1'.length)}`;
  assert.deepEqual(
    [
      wayFrom({ ways: ['name', 'google', 'other'] }, PAGE),
      wayFrom({ ways: ['name'] }, PAGE),
      wayFrom({ ways: ['google'] }, pageOf(2048)),
      wayFrom({ ways: ['google'] }, pageOf(2049)),
    ],
    ['google', null, 'google', null],
  );
});
