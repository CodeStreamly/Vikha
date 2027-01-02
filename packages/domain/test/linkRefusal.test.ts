// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What may be linked with what: the circle a new link would close, through the parts of a task too, the link two tasks
 * have already, and the one order of the reasons a link is refused for.
 *
 * @remarks
 * The cases are those of the design system's own tests of its links.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { LINK_KINDS } from '../src/linkKinds.ts';
import type { TaskLink } from '../src/links.ts';
import { linkCircle, linkRefusal, linkTwice, takesLinks } from '../src/linkRefusal.ts';
import type { LinkedItem, PlanLinks } from '../src/planLinks.ts';
import { makeLink, makeLinks, makeRead, makeWaiting } from './links.ts';
import { makeWork } from './plans.ts';

/** A link told in short: the task its kind is said of, the kind and the other task. */
type Told = readonly [from: string, kind: string, to: string];

/** The circle each of these would close, one at a time, over the links there are. */
function circlesOver(read: PlanLinks, ...told: readonly Told[]): (readonly string[] | null)[] {
  return told.map(([from, kind, to]) => linkCircle(read, { from, kind, to }));
}

/** The circle a link would close with the one that is there, both between the same two tasks. */
function circleOfTwo(there: string, asked: string): readonly string[] | null | undefined {
  const read = makeRead(makeWaiting('AC-1', 'AC-2'), ...makeLinks(['AC-2', there, 'AC-1']));
  return circlesOver(read, ['AC-1', asked, 'AC-2'])[0];
}

/** A sub-task of this task, not begun. */
function makePart(key: string, parent: string): LinkedItem {
  return makeWork({ key, type: 'subtask', parent, status: 'To Do', cat: 'todo' });
}

test('AC6: a circle of two and of three is told from the task that waits, and a second way to one is no circle', () => {
  const links = makeLinks(['BC-1', 'startAfterEnd', 'AC-1'], ['AC-2', 'startAfterEnd', 'BC-1']);
  const read = makeRead(makeWaiting('AC-1', 'BC-1', 'AC-2'), ...links);
  assert.deepEqual(
    circlesOver(
      read,
      ['AC-1', 'startAfterEnd', 'BC-1'],
      ['AC-1', 'startAfterEnd', 'AC-2'],
      ['AC-2', 'startAfterEnd', 'AC-1'],
    ),
    [['AC-1', 'BC-1'], ['AC-1', 'AC-2', 'BC-1'], null],
  );
});

test('AC6: a circle is counted on beginnings and ends, so two links that look like one by their tasks may be none', () => {
  assert.deepEqual(
    [
      circleOfTwo('endAfterEnd', 'startAfterStart'),
      circleOfTwo('endAfterStart', 'startAfterStart'),
      circleOfTwo('endAfterStart', 'endAfterEnd'),
      circleOfTwo('startAfterStart', 'startAfterEnd'),
      circleOfTwo('startAfterEnd', 'endAfterEnd'),
    ],
    [null, null, null, ['AC-1', 'AC-2'], ['AC-1', 'AC-2']],
  );
});

test('AC6: of two circles the shorter is told', () => {
  const links = makeLinks(
    ['AC-2', 'startAfterEnd', 'AC-3'],
    ['AC-3', 'startAfterEnd', 'AC-1'],
    ['AC-2', 'endAfterEnd', 'AC-1'],
  );
  const read = makeRead(makeWaiting('AC-1', 'AC-2', 'AC-3'), ...links);
  assert.deepEqual(circlesOver(read, ['AC-1', 'endAfterEnd', 'AC-2'], ['AC-1', 'endAfterStart', 'AC-2']), [
    ['AC-1', 'AC-2'],
    ['AC-1', 'AC-2', 'AC-3'],
  ]);
});

test('a link by meaning never closes a circle, nor is one closed through it or through a closed one', () => {
  const links = [
    ...makeLinks(['AC-2', 'startAfterEnd', 'AC-1'], ['AC-3', 'cameFrom', 'AC-1']),
    makeLink({ id: null, from: 'AC-3', to: null, closed: true }),
  ];
  const read = makeRead(makeWaiting('AC-1', 'AC-2', 'AC-3'), ...links);
  const meant = ['cameFrom', 'checks', 'related', 'repeats'].map((kind): Told => ['AC-1', kind, 'AC-2']);
  assert.deepEqual(circlesOver(read, ...meant, ['AC-1', 'startAfterEnd', 'AC-3']), [null, null, null, null, null]);
});

test('a task outside the plan may stand in a circle, and ends the search where it waits for nothing', () => {
  const read = makeRead(makeWaiting('AC-1', 'AC-2'), ...makeLinks(['AC-2', 'startAfterEnd', 'ZZ-1']));
  const round = makeRead(
    makeWaiting('AC-1', 'AC-2'),
    ...makeLinks(['AC-2', 'startAfterEnd', 'ZZ-1'], ['ZZ-1', 'startAfterEnd', 'AC-1']),
  );
  const asked: Told = ['AC-1', 'startAfterEnd', 'AC-2'];
  assert.deepEqual([circlesOver(read, asked), circlesOver(round, asked)], [[null], [['AC-1', 'AC-2', 'ZZ-1']]]);
});

test('a link of the plan closes no circle with itself', () => {
  const [link] = makeLinks(['AC-1', 'startAfterEnd', 'AC-2']);
  const back = { id: 'L-1', kind: 'startAfterEnd', from: 'AC-2', to: 'AC-1' };
  const read = makeRead(makeWaiting('AC-1', 'AC-2'), ...(link === undefined ? [] : [link]));
  assert.deepEqual([linkCircle(read, back), linkCircle(read, { ...back, id: 'L-2' })], [null, ['AC-2', 'AC-1']]);
});

/** A milestone with a task that names it alone, and the two sub-tasks of this one. */
function makeNested(): LinkedItem[] {
  return [
    makeWork({ key: 'AC-9', type: 'epic' }),
    makeWork({ epic: 'AC-9' }),
    makePart('AC-2', 'AC-1'),
    makePart('AC-3', 'AC-1'),
  ];
}

test('AC6: a task and what it stands in, at any level, never wait for each other, while its parts may', () => {
  const read = makeRead(makeNested());
  const asked = LINK_KINDS.slice(0, 5).map(({ id }) =>
    circlesOver(read, ['AC-2', id, 'AC-1'], ['AC-1', id, 'AC-2'], ['AC-9', id, 'AC-2'], ['AC-2', id, 'AC-3']),
  );
  const inside = [['AC-2', 'AC-1'], ['AC-1', 'AC-2'], ['AC-9', 'AC-2'], null];
  assert.deepEqual(asked, [inside, inside, inside, inside, [null, null, null, null]]);
});

test('two tasks each standing in the other are a circle, and looking for one comes to an end', () => {
  const read = makeRead([makePart('AC-1', 'AC-2'), makePart('AC-2', 'AC-1'), ...makeWaiting('AC-3')]);
  assert.deepEqual(circlesOver(read, ['AC-1', 'endAfterEnd', 'AC-2'], ['AC-3', 'endAfterEnd', 'AC-1']), [
    ['AC-1', 'AC-2'],
    null,
  ]);
});

/** A task with one part, and a third task beside them, two of the three waiting for each other so. */
function makeParted(from: string, kind: string, to: string): PlanLinks {
  const items = [...makeWaiting('AC-1'), makePart('AC-2', 'AC-1'), ...makeWaiting('AC-3')];
  return makeRead(items, ...makeLinks([from, kind, to]));
}

test('AC6: the end of a task waits for the ends of its parts, its beginning for none of theirs', () => {
  const [ends, begins] = [makeParted('AC-3', 'startAfterEnd', 'AC-1'), makeParted('AC-3', 'startAfterStart', 'AC-1')];
  const circle = ['AC-2', 'AC-3', 'AC-1'];
  assert.deepEqual(
    [
      circlesOver(ends, ['AC-2', 'startAfterEnd', 'AC-3'], ['AC-2', 'endAfterEnd', 'AC-3']),
      circlesOver(begins, ['AC-2', 'startAfterStart', 'AC-3']),
    ],
    [[circle, circle], [null]],
  );
});

test('AC6: a part begins no earlier than the task it stands in, and its end does not wait for that one’s', () => {
  const [starts, ends] = [makeParted('AC-1', 'startAfterEnd', 'AC-3'), makeParted('AC-1', 'endAfterEnd', 'AC-3')];
  const asked: Told = ['AC-3', 'startAfterEnd', 'AC-2'];
  assert.deepEqual([circlesOver(starts, asked), circlesOver(ends, asked)], [[['AC-3', 'AC-2', 'AC-1']], [null]]);
});

test('a milestone holds nothing of what stands under it, nor does that hold the milestone', () => {
  const items = [
    makeWork({ key: 'AC-9', type: 'epic' }),
    makeWork({ epic: 'AC-9', parent: 'AC-9' }),
    makePart('AC-2', 'AC-9'),
    ...makeWaiting('AC-3'),
  ];
  const [waits, holds] = [
    makeRead(items, ...makeLinks(['AC-9', 'startAfterEnd', 'AC-3'])),
    makeRead(items, ...makeLinks(['AC-3', 'startAfterEnd', 'AC-9'])),
  ];
  assert.deepEqual(
    [
      circlesOver(waits, ['AC-3', 'startAfterEnd', 'AC-1'], ['AC-3', 'startAfterEnd', 'AC-2']),
      circlesOver(holds, ['AC-1', 'startAfterEnd', 'AC-3'], ['AC-2', 'startAfterEnd', 'AC-3']),
    ],
    [
      [null, null],
      [null, null],
    ],
  );
});

/** Three links between two tasks: one by time and two by meaning. */
function makePair(): readonly [PlanLinks, TaskLink[]] {
  const links = makeLinks(['AC-1', 'cameFrom', 'AC-2'], ['AC-1', 'startAfterEnd', 'AC-2'], ['AC-1', 'related', 'AC-2']);
  return [makeRead(makeWaiting('AC-1', 'AC-2', 'AC-3'), ...links), links];
}

test('AC6: two tasks have one link by time whatever its kind and whoever waits, and by meaning one of each', () => {
  const [read, [came, time, near]] = makePair();
  const twice = (from: string, kind: string, to: string): unknown => linkTwice(read, { from, kind, to });
  assert.deepEqual(
    [
      [twice('AC-1', 'endAfterStart', 'AC-2'), twice('AC-2', 'startAfterEnd', 'AC-1')],
      [twice('AC-1', 'cameFrom', 'AC-2'), twice('AC-2', 'cameFrom', 'AC-1'), twice('AC-1', 'checks', 'AC-2')],
      [twice('AC-1', 'related', 'AC-2'), twice('AC-2', 'related', 'AC-1')],
      [twice('AC-1', 'startAfterEnd', 'AC-3'), twice('AC-1', 'related', 'AC-3')],
    ],
    [
      [time, time],
      [came, null, null],
      [near, near],
      [null, null],
    ],
  );
});

test('a link of the plan is not its own second', () => {
  const [read] = makePair();
  const asked = { kind: 'startAfterEnd', from: 'AC-1', to: 'AC-2' };
  assert.deepEqual(
    [linkTwice(read, { ...asked, id: 'L-2' }), linkTwice(read, { ...asked, id: 'L-3' })?.id],
    [null, 'L-2'],
  );
});

test('a link is made on a task and a sub-task, never on a milestone, an invoice’s row or ongoing work', () => {
  const tasks = [
    makeWork(),
    makePart('AC-2', 'AC-1'),
    makeWork({ type: 'epic' }),
    makeWork({ invoice: true }),
    makeWork({ loe: true }),
  ];
  assert.deepEqual(tasks.map(takesLinks), [true, true, false, false, false]);
});

/** Whoever asks may link anything, and no tracker keeps a task. */
const FREE = { mayLink: () => true, isTracked: () => false };

/** Two tasks linked already, one that waits for the second, and one nothing is said of. */
function makeChain(): PlanLinks {
  const links = makeLinks(['AC-2', 'startAfterEnd', 'AC-1'], ['AC-3', 'startAfterEnd', 'AC-2']);
  return makeRead([...makeWaiting('AC-1', 'AC-2', 'AC-3'), makeWork({ key: 'AC-4', formerKeys: ['OLD-4'] })], ...links);
}

test('AC6: a link is refused for a task that is gone, for being to itself, as a second one and for its circle', () => {
  const read = makeChain();
  const why = (from: string, kind: string, to: string): unknown => linkRefusal(read, { from, kind, to }, FREE);
  assert.deepEqual(
    [
      [why('AC-1', 'startAfterEnd', 'AC-8'), why('AC-8', 'checks', 'AC-1'), why('AC-1', 'blocks', 'AC-4')],
      [why('AC-1', 'startAfterEnd', 'AC-1'), why('AC-4', 'related', 'OLD-4')],
      why('AC-1', 'startAfterEnd', 'AC-2'),
      why('AC-1', 'startAfterEnd', 'AC-3'),
      [why('AC-1', 'startAfterEnd', 'AC-4'), why('AC-1', 'checks', 'AC-2')],
    ],
    [
      [{ kind: 'gone' }, { kind: 'gone' }, { kind: 'gone' }],
      [{ kind: 'self' }, { kind: 'self' }],
      { kind: 'twice', link: makeLink({ from: 'AC-2', to: 'AC-1' }) },
      { kind: 'circle', keys: ['AC-1', 'AC-3', 'AC-2'] },
      [null, null],
    ],
  );
});

test('a tracker’s task is not the one that waits by time, and may be at the other end or linked by meaning', () => {
  const read = makeChain();
  const rights = { ...FREE, isTracked: (key: string) => key === 'AC-4' };
  const why = (from: string, kind: string, to: string): unknown => linkRefusal(read, { from, kind, to }, rights)?.kind;
  assert.deepEqual(
    [
      why('AC-4', 'startAfterEnd', 'AC-1'),
      why('OLD-4', 'endAfterStart', 'AC-1'),
      why('AC-1', 'startAfterEnd', 'AC-4'),
      why('AC-4', 'checks', 'AC-1'),
    ],
    ['tracker', 'tracker', undefined, undefined],
  );
});

test('AC6: the reasons come in one order: gone, not theirs, a tracker’s, itself, the second, the circle', () => {
  const read = makeRead(makeWaiting('AC-1', 'AC-2'), ...makeLinks(['AC-2', 'startAfterEnd', 'AC-1']));
  const [nobody, tracked] = [
    { mayLink: () => false, isTracked: () => true },
    { ...FREE, isTracked: () => true },
  ];
  const why = (to: string, rights: typeof FREE): unknown =>
    linkRefusal(read, { from: 'AC-1', kind: 'startAfterEnd', to }, rights)?.kind;
  assert.deepEqual(
    [why('AC-8', nobody), why('AC-1', nobody), why('AC-1', tracked), why('AC-1', FREE), why('AC-2', FREE)],
    ['gone', 'forbidden', 'tracker', 'self', 'twice'],
  );
});

test('who may link is asked with the tasks’ present keys, and a link asked by a former one is judged by them', () => {
  const read = makeRead([makeWork({ formerKeys: ['OLD-1'] }), makeWork({ key: 'AC-2' })], makeLink());
  const asked: unknown[] = [];
  const mayLink = (ends: unknown): boolean => asked.push(ends) > 0;
  const why = linkRefusal(read, { from: 'OLD-1', kind: 'endAfterEnd', to: 'AC-2' }, { ...FREE, mayLink });
  assert.deepEqual(
    [asked, why],
    [[{ from: 'AC-1', kind: 'endAfterEnd', to: 'AC-2' }], { kind: 'twice', link: makeLink() }],
  );
});
