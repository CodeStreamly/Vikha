// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A task kept in Vikha made, changed, moved, commented on, cancelled and opened again: what the server is asked for each
 * save the design system's own form, board and conversation make, and what the page then holds.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { USUAL_WORK } from '@vikha/domain';
import { makeLumenWork } from '@vikha/domain/testing';
import type { WindowTask } from '../../../src/application/ownTaskChange.ts';
import { openDesignSystem } from '../../designSystem.ts';
import { makeOwnTask, makeTaskAsked } from '../../ownTasks.ts';
import { RENAMED, ShopPage } from '../../shopPage.ts';

const design = await openDesignSystem();

/** A milestone, another one, a task under the first and a sub-task under that. */
function makeItems(): WindowTask[] {
  const over = { type: 'epic', kind: 'epic' } as const;
  return [
    makeOwnTask({ ...over, key: 'AC-2', title: 'Launch' }),
    makeOwnTask({ ...over, key: 'AC-3', title: 'Growth' }),
    makeOwnTask({ parent: 'AC-2', epic: 'AC-2', description: 'Cards' }),
    makeOwnTask({ type: 'subtask', kind: 'subtask', key: 'AC-4', title: 'Refunds', parent: 'AC-1', epic: 'AC-2' }),
    makeOwnTask({ key: 'AC-5', title: 'Banner', labels: ['Launch'] }),
  ];
}

/** The shop open with those tasks, or with these. */
function openShop(items = makeItems()): ShopPage {
  return new ShopPage(design, { items, work: USUAL_WORK });
}

void test('AC1: a task made with a title alone names its project, its type, its status and the usual priority, and nothing else', async () => {
  const page = openShop([]);
  const kept = await page.make({ project: 'shop' }, { title: ' Checkout ' });
  assert.deepEqual(page.server.asked, [{ task: makeTaskAsked(), comment: null }]);
  assert.deepEqual([kept.key, page.task('AC-41').title], ['AC-41', 'Checkout']);
});

void test('AC2: everything the form of a task says is sent, and the page holds it as the server kept it', async () => {
  const page = openShop();
  const words = { title: 'Pay', description: 'By card', assignee: 'dev-1' };
  const days = { start: '2026-12-07', due: '2026-12-11' };
  const limits = { notBefore: '2026-12-01', notAfter: '2026-12-31', ai: true };
  const agents = { repo: 'acme/shop', criteria: ['It pays'], components: ['checkout'], agents: false as const };
  const marks = { priority: 'low' as const, labels: ['Launch'] };
  const [said, at] = [
    { ...words, ...days, ...limits, ...agents, ...marks },
    { project: 'shop', parent: 'AC-2' },
  ];
  const blocked = { state: 'blocked', blockedNote: 'The bank', kind: 'story' };
  const kept = await page.make(at, { ...said, ...blocked, why: 'agreed ' });
  const task = { ...said, ...blocked, ...at };
  assert.deepEqual(page.server.asked, [{ task, comment: 'agreed' }]);
  page.readAgain();
  assert.deepEqual([page.task(kept.key).description, page.task(kept.key).epic], ['By card', 'AC-2']);
});

void test('AC2: a sub-task made at work already is sent under its task with its hours, what is left of them left to the server', async () => {
  const page = openShop();
  await page.make({ project: 'shop', parent: 'AC-1' }, { title: 'Receipts', estimate: 8, state: 'progress' });
  const place = { title: 'Receipts', project: 'shop', parent: 'AC-1' };
  const task = { ...place, kind: 'subtask', state: 'progress', estimate: 8 };
  assert.deepEqual(page.server.asked, [{ task, comment: null }]);
});

void test('AC1: a milestone is made with who answers for it and stands under nothing', async () => {
  const page = openShop();
  await page.make({ project: 'shop' }, { title: 'Sale', kind: 'epic', owner: 'dev-1', epic: 'AC-2' });
  const task = { title: 'Sale', project: 'shop', kind: 'epic', state: 'todo' };
  assert.deepEqual(page.server.asked, [{ task: { ...task, owner: 'dev-1' }, comment: null }]);
});

void test('AC1: a task opened from a milestone and taken out of it, or put into another, is made where the form says', async () => {
  const page = openShop();
  await page.make({ project: 'shop', parent: 'AC-2' }, { title: 'Alone', epic: null });
  await page.make({ project: 'shop', parent: 'AC-2' }, { title: 'Later', epic: 'AC-3' });
  assert.deepEqual(page.server.asked, [
    { task: makeTaskAsked({ title: 'Alone' }), comment: null },
    { task: makeTaskAsked({ title: 'Later', parent: 'AC-3' }), comment: null },
  ]);
});

/** A change typed in the form of a task, and the fields the server is asked to change: as they were, as they are to be. */
const CHANGES: readonly [string, string, Partial<WindowTask>, object, object][] = [
  ['a due day', 'AC-1', { due: '2026-12-11' }, { due: null }, { due: '2026-12-11' }],
  ['a description taken away', 'AC-1', { description: '' }, { description: 'Cards' }, { description: null }],
  ['another milestone', 'AC-1', { epic: 'AC-3' }, { parent: 'AC-2' }, { parent: 'AC-3' }],
  ['no milestone', 'AC-1', { epic: null }, { parent: 'AC-2' }, { parent: null }],
  ['who answers for a milestone', 'AC-2', { owner: 'dev-1' }, { owner: null }, { owner: 'dev-1' }],
  ['an estimate', 'AC-4', { estimate: 8 }, { estimate: null }, { estimate: 8 }],
  ['another type', 'AC-1', { kind: 'bug' }, { kind: 'task' }, { kind: 'bug' }],
  ['a stop with no word of why', 'AC-1', { state: 'blocked' }, { state: 'todo' }, { state: 'blocked' }],
  ['a priority', 'AC-1', { priority: 'high' }, { priority: 'normal' }, { priority: 'high' }],
  ['labels', 'AC-1', { labels: ['Launch'] }, { labels: null }, { labels: ['Launch'] }],
  ['the last label taken away', 'AC-5', { labels: [] }, { labels: ['Launch'] }, { labels: null }],
  ['done with AI', 'AC-1', { ai: true }, { ai: null }, { ai: true }],
];

for (const [name, key, typed, was, task] of CHANGES) {
  void test(`AC3: ${name} is sent alone, with what it was and why`, async () => {
    const page = openShop();
    await page.edit(key, { ...typed, why: 'agreed' });
    assert.deepEqual(page.server.asked, [{ was, task, comment: 'agreed' }]);
  });
}

void test('AC3: a card moved is sent by the status’s id alone, and the page holds what the server kept', async () => {
  const page = openShop();
  await page.move('AC-1', 'review');
  assert.deepEqual(page.server.asked, [{ was: { state: 'todo' }, task: { state: 'review' }, comment: null }]);
  assert.deepEqual([page.task('AC-1').state, page.task('AC-1').history.length], ['review', 1]);
});

void test('AC5: a task cancelled and opened again changes its status each time and keeps all else', async () => {
  const page = openShop();
  await page.edit('AC-1', { state: 'canceled', why: 'not needed' });
  await page.edit('AC-1', { state: 'todo' });
  assert.deepEqual(page.server.asked, [
    { was: { state: 'todo' }, task: { state: 'canceled' }, comment: 'not needed' },
    { was: { state: 'canceled' }, task: { state: 'todo' }, comment: null },
  ]);
  assert.deepEqual([page.task('AC-1').description, page.task('AC-1').history.length], ['Cards', 2]);
});

void test('AC1: the types and statuses of a workspace that kept none of the first ones go by their ids', async () => {
  const work = makeLumenWork();
  const page = new ShopPage(design, { items: [], work });
  const { key } = await page.make({ project: 'shop' }, { title: 'Teaser' });
  await page.edit(key, { state: 'aired' });
  const task = makeTaskAsked({ title: 'Teaser', kind: 'shoot', state: 'ideas' });
  assert.deepEqual(page.server.asked, [
    { task, comment: null },
    { was: { state: 'ideas' }, task: { state: 'aired' }, comment: null },
  ]);
});

void test('AC3: a task of a type and a status somebody removed is changed without a word of either', async () => {
  const page = openShop([makeOwnTask({ kind: 'gone', kindName: 'Shoot', state: 'gone', statusName: 'Aired' })]);
  const change = page.edit('AC-1', { title: 'Pay' });
  await assert.rejects(change, /nothing is called «gone»/u);
  assert.deepEqual(page.server.asked, [RENAMED]);
});

/** A sub-task at work: its hours, what is said to be left, and what is spent. */
const makeStarted = (over: Partial<WindowTask>): WindowTask[] => {
  const sub = { type: 'subtask', kind: 'subtask', key: 'AC-4', parent: 'AC-1' } as const;
  const going = {
    state: 'progress',
    status: 'In Progress',
    cat: 'progress',
    estimate: 8,
    estimateAt: '2026-12-02',
  } as const;
  return [makeOwnTask(), makeOwnTask({ ...sub, ...going, ...over })];
};

/** What is known of the hours left, what the form says of them, and what the server is asked. */
const HOURS: readonly [string, Partial<WindowTask>, Partial<WindowTask>, object][] = [
  ['said over the hours shown', { spent: 3 }, { remaining: 4 }, { was: { remaining: 5 }, task: { remaining: 4 } }],
  [
    'said over those said before',
    { remaining: 6 },
    { remaining: 0 },
    { was: { remaining: 6 }, task: { remaining: 0 } },
  ],
  [
    'said with no day of the estimate',
    { spent: 3, estimateAt: null },
    { remaining: 4 },
    { was: { remaining: 5 }, task: { remaining: 4 } },
  ],
  ['taken away', { remaining: 6 }, { remaining: null }, { was: { remaining: 6 }, task: { remaining: null } }],
];

for (const [name, held, typed, asked] of HOURS) {
  void test(`AC2: hours left ${name} are sent with the hours the page showed`, async () => {
    const page = openShop(makeStarted(held));
    await page.edit('AC-4', { ...typed, why: 'more to do' });
    assert.deepEqual(page.server.asked, [{ ...asked, comment: 'more to do' }]);
  });
}

void test('the hours left of a task blocked before anybody began it are said over none: nothing fixed its estimate yet', async () => {
  const page = openShop(makeStarted({ state: 'blocked', status: 'Blocked', estimateAt: null }));
  await page.edit('AC-4', { remaining: 4 });
  assert.deepEqual(page.server.asked, [{ was: { remaining: null }, task: { remaining: 4 }, comment: null }]);
  assert.equal(page.task('AC-4').remaining, 4);
});

void test('AC2: a card of work with hours nobody corrected is moved without a word of the hours', async () => {
  const page = openShop(makeStarted({ spent: 3 }));
  await page.move('AC-4', 'review');
  assert.deepEqual(page.server.asked, [{ was: { state: 'progress' }, task: { state: 'review' }, comment: null }]);
});

void test('AC2: work started with an estimate says its status alone: the server counts what is left of it', async () => {
  const [task, sub] = makeStarted({ state: 'todo', status: 'To Do', cat: 'todo', estimateAt: null });
  const page = openShop([task, sub].flatMap((one) => one ?? []));
  await page.move('AC-4', 'progress');
  assert.deepEqual(page.server.asked, [{ was: { state: 'todo' }, task: { state: 'progress' }, comment: null }]);
});

void test('AC4: a comment and an answer to it are sent in their words, and come back as the server keeps them', async () => {
  const page = openShop();
  await page.say('AC-1', ' Paid? ');
  await page.say('AC-1', 'Yes', 'c-1');
  assert.deepEqual(page.server.asked, [{ text: 'Paid?' }, { text: 'Yes', to: 'c-1' }]);
  assert.deepEqual(
    page.task('AC-1').comments?.map(({ id, text }) => [id, text]),
    [
      ['c-1', 'Paid?'],
      ['c-2', 'Yes'],
    ],
  );
});

void test('AC3: a field the server said nothing of is what was empty before it is filled', async () => {
  const { notBefore: _notBefore, repo: _repo, ...task } = makeOwnTask();
  const page = openShop([task]);
  await page.edit('AC-1', { notBefore: '2026-12-07' });
  const asked = { was: { notBefore: null }, task: { notBefore: '2026-12-07' }, comment: null };
  assert.deepEqual(page.server.asked, [asked]);
});

void test('AC3: a form saved with nothing changed asks nothing and leaves the task as it is', async () => {
  const page = openShop();
  const kept = await page.edit('AC-1', { title: 'Checkout ' });
  assert.deepEqual([page.server.asked, kept], [[], makeItems()[2]]);
});
