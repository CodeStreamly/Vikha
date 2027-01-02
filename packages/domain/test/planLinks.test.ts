// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The links of a plan read from a task's side: what still holds one, by the kind and by how the other task stands, what
 * it holds itself, and the tasks it begins after the end of.
 *
 * @remarks
 * The cases are those of the design system's own tests of its links.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { LINK_KINDS } from '../src/linkKinds.ts';
import type { TaskLink } from '../src/links.ts';
import { holdsOf, isLinkOpen, keysAfter, keysBefore, linksIn, waitsOf, type LinkedItem } from '../src/planLinks.ts';
import { drawnMeaning } from '../src/taskRules.ts';
import { WORK_MEANINGS } from '../src/work.ts';
import { makeLink, makeLinks, makeRead, makeWaiting } from './links.ts';
import { makeWork } from './plans.ts';

/** The kinds by time, in their order, then those by meaning. */
const KINDS = LINK_KINDS.map(({ id }) => id);

/** Whether each kind still holds the first task while the second stands so; the link to it may say more. */
function heldBy(other: Partial<LinkedItem>, told: Partial<TaskLink> = {}): boolean[] {
  const read = makeRead([...makeWaiting('AC-1'), { ...makeWork({ key: 'AC-2', began: null }), ...other }]);
  return KINDS.map((kind) => isLinkOpen(read, makeLink({ kind, ...told })));
}

/** What the eight kinds say when each of the four by time says this and none by meaning holds anybody. */
function byTime(...said: readonly [boolean, boolean, boolean, boolean]): boolean[] {
  return [...said, false, false, false, false];
}

/** The tasks at the other ends, in the order given. */
function othersOf(ends: readonly { readonly other: string | null }[]): (string | null)[] {
  return ends.map(({ other }) => other);
}

test('AC3: what holds a task is told by the kind and by what the status of the other one means', () => {
  const held = Object.fromEntries(WORK_MEANINGS.map((means) => [means, heldBy(drawnMeaning(means))]));
  const [all, untilEnd, none] = [
    byTime(true, true, true, true),
    byTime(true, false, true, false),
    byTime(false, false, false, false),
  ];
  assert.deepEqual(held, {
    ...{ backlog: all, todo: all, blocked: all },
    ...{ progress: untilEnd, review: untilEnd, waiting: untilEnd },
    ...{ done: none, canceled: none },
  });
});

test('AC3: a tracker’s status that stands for a finished one frees what waited, whatever category it has there', () => {
  assert.deepEqual(heldBy({ status: 'Done', cat: 'progress' }), byTime(false, false, false, false));
});

test('AC3: a task begun and then blocked or moved back frees what waited for its beginning alone', () => {
  const began = '2026-11-20';
  assert.deepEqual(
    [heldBy({ status: 'Blocked', began }), heldBy({ status: 'To Do', cat: 'todo', began })],
    [byTime(true, false, true, false), byTime(true, false, true, false)],
  );
});

test('a task a tracker calls canceled or finished holds nobody, whatever category either is of', () => {
  assert.deepEqual(
    [heldBy({ status: 'Canceled', cat: 'progress' }), heldBy({ status: 'To Do', cat: 'done' })],
    [byTime(false, false, false, false), byTime(false, false, false, false)],
  );
});

test('AC3: an end closed to the reader holds as it was sent', () => {
  const [all, none] = [byTime(true, true, true, true), byTime(false, false, false, false)];
  const closed = { to: null, closed: true } as const;
  assert.deepEqual(
    [heldBy({}, { ...closed, open: true }), heldBy({}, { ...closed, open: false }), heldBy({}, closed)],
    [all, none, none],
  );
});

test('AC3: a task the tracker alone names holds until it is said to be free, and one nobody knows holds nobody', () => {
  const [all, none] = [byTime(true, true, true, true), byTime(false, false, false, false)];
  const [asked, unknown] = [{ to: 'OPS-1', tracker: true }, { to: 'AC-9' }] as const;
  assert.deepEqual(
    [
      heldBy({}, asked),
      heldBy({}, { ...asked, open: false }),
      heldBy({}, unknown),
      heldBy({}, { ...unknown, open: true }),
    ],
    [all, none, none, none],
  );
});

test('a link of a kind Vikha does not know holds nobody and is not among a task’s', () => {
  const link = makeLink({ kind: 'blocks' });
  const read = makeRead(makeWaiting('AC-1', 'AC-2'), link);
  assert.deepEqual([isLinkOpen(read, link), read.of('AC-1')], [false, []]);
});

test('a task’s links are each told from its own side, a closed end with no key', () => {
  const links = [
    ...makeLinks(['AC-1', 'checks', 'AC-2'], ['AC-3', 'startAfterEnd', 'AC-1'], ['AC-3', 'repeats', 'AC-2']),
    makeLink({ id: null, kind: 'related', to: null, closed: true }),
  ];
  const read = makeRead(makeWaiting('AC-1', 'AC-2', 'AC-3'), ...links);
  const told = read.of('AC-1').map(({ link, kind, side, other }) => [link, kind.id, side, other]);
  assert.deepEqual(
    [told, read.of('AC-8')],
    [
      [
        [links[0], 'checks', 'from', 'AC-2'],
        [links[1], 'startAfterEnd', 'to', 'AC-3'],
        [links[3], 'related', 'from', null],
      ],
      [],
    ],
  );
});

test('a task is found by its key and by a number it had, its own key before another’s old one', () => {
  const [moved, other] = [makeWork({ formerKeys: ['AC-2', 'AC-3'] }), makeWork({ key: 'AC-3' })];
  const { item } = linksIn({ items: [moved, other], links: [] });
  assert.deepEqual([item('AC-1'), item('AC-2'), item('AC-3'), item('AC-4')], [moved, moved, other, undefined]);
});

/** A task held by seven links, one of them free: by tasks of the plan, by a former number, from outside it and closed. */
function makeHeld(): TaskLink[] {
  return [
    makeLink({ id: null, to: null, closed: true, open: true }),
    makeLink({ to: 'OPS-10', tracker: true }),
    makeLink({ to: 'OPS-2', tracker: true }),
    makeLink({ kind: 'startAfterStart', to: 'AC-2' }),
    makeLink({ to: 'AC-4' }),
    makeLink({ to: 'ZZ-7' }),
    makeLink({ to: 'AC-3' }),
    makeLink({ kind: 'endAfterEnd', to: 'AC-5' }),
  ];
}

/** The plan those stand in: the third task stands first, the fourth is done, the fifth had another number. */
function makeHolders(): LinkedItem[] {
  return [
    ...makeWaiting('AC-3', 'AC-1', 'AC-2'),
    makeWork({ key: 'AC-4', status: 'Done', cat: 'done' }),
    makeWork({ key: 'AC-5', formerKeys: ['ZZ-7'] }),
  ];
}

test('AC3: what holds a task’s start and its end is told in the plan’s order, then from outside it, then closed', () => {
  const read = makeRead(makeHolders(), ...makeHeld());
  assert.deepEqual(
    [
      othersOf(waitsOf(read, 'AC-1', 'start')),
      othersOf(waitsOf(read, 'AC-1', 'end')),
      othersOf(waitsOf(read, 'AC-1')),
      waitsOf(read, 'AC-3'),
    ],
    [
      ['AC-3', 'AC-2', 'ZZ-7', 'OPS-2', 'OPS-10', null],
      ['AC-5'],
      ['AC-3', 'AC-2', 'AC-5', 'ZZ-7', 'OPS-2', 'OPS-10', null],
      [],
    ],
  );
});

test('a task begins after the end of those it waits for in turn, whatever they stand in, each once and no closed one', () => {
  const read = makeRead(makeHolders(), ...makeHeld(), makeLink({ id: 'L-2', to: 'AC-3' }));
  assert.deepEqual(
    [keysBefore(read, 'AC-1'), keysAfter(read, 'AC-3'), keysAfter(read, 'AC-2'), keysAfter(read, 'AC-5')],
    [['AC-3', 'AC-4', 'ZZ-7', 'OPS-2', 'OPS-10'], ['AC-1'], [], []],
  );
});

test('the tasks that begin after one are told in the order their links were made', () => {
  const links = makeLinks(['AC-3', 'startAfterEnd', 'AC-1'], ['AC-2', 'startAfterEnd', 'AC-1']);
  const read = makeRead(makeWaiting('AC-1', 'AC-2', 'AC-3'), ...links);
  assert.deepEqual([keysAfter(read, 'AC-1'), keysBefore(read, 'AC-1')], [['AC-3', 'AC-2'], []]);
});

test('only a sub-task is a part, of its task and not of a milestone it is right under', () => {
  const read = makeRead([
    makeWork({ key: 'AC-9', type: 'epic' }),
    makeWork({ parent: 'AC-9' }),
    makeWork({ key: 'AC-2', type: 'subtask', parent: 'AC-1' }),
    makeWork({ key: 'AC-3', type: 'subtask', parent: 'AC-9' }),
    makeWork({ key: 'AC-4', parent: 'AC-1' }),
  ]);
  assert.deepEqual(
    [['AC-1', 'AC-2', 'AC-3', 'AC-4'].map(read.whole), read.parts('AC-1'), read.parts('AC-9')],
    [[undefined, 'AC-1', undefined, undefined], ['AC-2'], []],
  );
});

/** Those whose start and whose end a task holds while the one that waits stands so. */
function holdsWhile(waiting: Partial<LinkedItem>, kind: string): (string | null)[][] {
  const read = makeRead([{ ...makeWork(), ...waiting }, ...makeWaiting('AC-2')], makeLink({ kind }));
  const { start, end } = holdsOf(read, 'AC-2');
  return [othersOf(start), othersOf(end)];
}

test('AC3: a task holds the start of one not begun where it stands, and the end of any that is not over', () => {
  const standing = WORK_MEANINGS.map((means) => {
    const drawn = { ...drawnMeaning(means), began: '2026-11-20' };
    return [holdsWhile(drawn, 'startAfterEnd'), holdsWhile(drawn, 'endAfterEnd')];
  });
  const [waits, goesOn, over] = [
    [
      [['AC-1'], []],
      [[], ['AC-1']],
    ],
    [
      [[], []],
      [[], ['AC-1']],
    ],
    [
      [[], []],
      [[], []],
    ],
  ];
  assert.deepEqual(standing, [waits, waits, goesOn, goesOn, goesOn, waits, over, over]);
});

test('a task holds one closed to the reader, and nobody by meaning, once finished, or where the other is not there', () => {
  const links = [
    makeLink({ id: null, from: null, closed: true }),
    makeLink({ kind: 'endAfterEnd', from: 'AC-9' }),
    makeLink({ kind: 'checks' }),
    makeLink({ from: 'AC-2', to: 'AC-1' }),
  ];
  const held = [makeWaiting('AC-1', 'AC-2'), [makeWork(), makeWork({ key: 'AC-2', cat: 'done', status: 'Done' })]].map(
    (items) => holdsOf(makeRead(items, ...links), 'AC-2'),
  );
  assert.deepEqual(
    held.map(({ start, end }) => [othersOf(start), end]),
    [
      [[null], []],
      [[], []],
    ],
  );
});
