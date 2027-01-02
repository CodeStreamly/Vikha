// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What the histories of two tasks say of a link between them, and where the other task stood that day. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { LinkTurn } from '../../src/domain/linkLines.ts';
import { linkLines } from '../../src/domain/linkLines.ts';
import { makeKeptLink, makeLinkLine } from '../links.ts';
import { linkedNow, type LinkedNow } from '../../src/domain/linkedNow.ts';
import type { OwnTask } from '../../src/domain/ownTasks.ts';
import { makeChangeMade, makeHeldTasks, makeOwnTask } from '../ownTasks.ts';
import { makeMilestone } from '../planning.ts';

/** The link made by pm-1 now, unless told otherwise. */
const makeTurn = (over: Partial<LinkTurn> = {}): LinkTurn => ({
  link: makeKeptLink(),
  isThere: true,
  made: makeChangeMade(),
  ...over,
});

/** A story of «Harbor» held by a bug of «Pier». */
const makeTwo = (more: readonly OwnTask[] = []): LinkedNow => {
  const tasks = [
    makeOwnTask('ACME-2', { kind: 'bug', project: 'pier' }),
    makeOwnTask('ACME-3', { kind: 'story' }, { formerKeys: ['OLD-3'] }),
  ];
  const plan = {
    items: [
      makeMilestone({ type: 'task' }),
      makeMilestone({ key: 'AC-2', type: 'task', project: null }),
      makeMilestone({ key: 'AC-3', type: 'task', invoice: true }),
    ],
    links: [],
  };
  return linkedNow(makeHeldTasks([...tasks, ...more]), plan);
};

test('a link made has a line in the history of both tasks, each with its side, the other task and where that one stands', () => {
  assert.deepEqual(linkLines(makeTwo(), makeTurn()), [
    { key: 'ACME-3', change: makeLinkLine({ side: 'from', to: 'ACME-2', stood: { type: 'bug', project: 'pier' } }) },
    { key: 'ACME-2', change: makeLinkLine({ side: 'to', to: 'ACME-3', stood: { type: 'story', project: 'harbor' } }) },
  ]);
});

test('a link taken away names the other task as the one that was there, with who did it, their agent and why', () => {
  const made = makeChangeMade({ by: 'dev-1', comment: 'Not needed', agent: 'Claude' });
  const [line] = linkLines(makeTwo(), makeTurn({ isThere: false, made }));
  assert.deepEqual(
    line?.change,
    makeLinkLine({ ...made, from: 'ACME-2', to: null, stood: { type: 'bug', project: 'pier' } }),
  );
});

test('a link with a task of a tracker has one line, in the history of the task kept in Vikha, whichever its side', () => {
  const other = { stood: { type: 'task', project: 'site' } } as const;
  const [from, to] = [makeKeptLink({ to: 'AC-1' }), makeKeptLink({ from: 'AC-1' })];
  assert.deepEqual(linkLines(makeTwo(), makeTurn({ link: from })), [
    { key: 'ACME-3', change: makeLinkLine({ side: 'from', to: 'AC-1', ...other }) },
  ]);
  assert.deepEqual(linkLines(makeTwo(), makeTurn({ link: to })), [
    { key: 'ACME-2', change: makeLinkLine({ side: 'to', to: 'AC-1', ...other }) },
  ]);
});

test('a link between two tasks of a tracker, or with one no plan holds, has no line', () => {
  assert.deepEqual(linkLines(makeTwo(), makeTurn({ link: makeKeptLink({ to: 'ZZ-1' }) })), []);
  assert.deepEqual(linkLines(makeTwo(), makeTurn({ link: makeKeptLink({ from: 'AC-1', to: 'AC-2' }) })), []);
});

test('a task asked for by a key it had is told by the one it has, and one of no project stood nowhere', () => {
  const now = makeTwo([makeOwnTask('ACME-4', { project: null })]);
  const lines = linkLines(now, makeTurn({ link: makeKeptLink({ from: 'OLD-3', to: 'ACME-4' }) }));
  assert.deepEqual(lines, [
    { key: 'ACME-3', change: makeLinkLine({ side: 'from', to: 'ACME-4', stood: null }) },
    { key: 'ACME-4', change: makeLinkLine({ side: 'to', to: 'ACME-3', stood: { type: 'story', project: 'harbor' } }) },
  ]);
});

test('AC6: an invoice’s task stood nowhere for a line: once it is gone nothing would tell who may not know of it', () => {
  const told = linkLines(makeTwo(), makeTurn({ isThere: false, link: makeKeptLink({ kind: 'related', to: 'AC-3' }) }));
  const line = makeLinkLine({ kind: 'related', from: 'AC-3', to: null, stood: null });
  assert.deepEqual(told, [{ key: 'ACME-3', change: line }]);
});
