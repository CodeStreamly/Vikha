// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The tasks of the invented studio's own website as a day has them: their words, their people and their days, which are
 * the invented data itself, asserted as it is.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { STUDIO_LINKS, studioOwnTasks } from '../../src/infrastructure/demo/ownTasks.ts';
import { workOn } from '../../src/infrastructure/demo/work.ts';

/** Why the days of work older than the project's tasks are said. */
const BEFORE = 'It was under way before we kept it here';

/** The tasks as the studio has them on a Friday, by their titles. */
const onFriday = (): Map<string, unknown> =>
  new Map(studioOwnTasks('2026-12-18').map((asked) => [asked.task.title, asked]));

test('AC4: the studio’s first milestone and the pages under it, with what was said of them and when they began', () => {
  const tasks = onFriday();
  assert.deepEqual(tasks.get('New portfolio is online'), {
    by: 'acct-pm',
    task: {
      ...{ project: 'Studio website', state: 'progress', title: 'New portfolio is online', kind: 'epic' },
      ...{ owner: 'acct-pm', start: '2026-11-30', due: '2027-01-15' },
    },
    ...{ said: [], moved: null, days: { began: '2026-11-30', comment: BEFORE } },
  });
  assert.deepEqual(tasks.get('Case study pages'), {
    by: 'acct-pm',
    task: {
      ...{ project: 'Studio website', state: 'progress', title: 'Case study pages', kind: 'story' },
      ...{ parent: 'New portfolio is online', components: ['Portfolio'], assignee: 'acct-nadia' },
      ...{ priority: 'high', labels: ['Launch'] },
      description: 'Each case tells what the client asked for, what we made and what came of it.',
      criteria: ['Three cases are published', 'Every case opens in under two seconds'],
      ...{ start: '2026-12-07', due: '2027-01-01' },
    },
    said: [
      { by: 'acct-lee', text: 'Do we show the budget of each project?' },
      { by: 'acct-pm', text: 'No, only how long it took and who worked on it.' },
    ],
    ...{ moved: null, days: { began: '2026-12-07', comment: BEFORE } },
  });
});

test('the other work of the first milestone: a call not started, and a defect in review', () => {
  const tasks = onFriday();
  const under = { project: 'Studio website', parent: 'New portfolio is online' };
  assert.deepEqual(tasks.get('A visitor books a call'), {
    by: 'acct-pm',
    task: {
      ...{ ...under, state: 'todo', title: 'A visitor books a call', kind: 'story', assignee: 'acct-omar' },
      ...{ start: '2027-01-04', due: '2027-01-13', labels: ['Launch', 'Client feedback'] },
    },
    ...{ said: [], moved: null },
  });
  assert.deepEqual(tasks.get('Contact form loses the phone number'), {
    by: 'acct-theo',
    task: {
      ...{ ...under, state: 'review', title: 'Contact form loses the phone number', kind: 'bug' },
      ...{ assignee: 'acct-theo', start: '2026-12-11', due: '2026-12-18' },
      ...{ priority: 'high', labels: ['Client feedback'] },
      description: 'The phone number a visitor types is not in the letter we get.',
    },
    ...{ said: [], moved: null },
  });
});

test('AC4: the pieces of the pages: one under way, one done last week, one ahead', () => {
  const tasks = onFriday();
  const piece = { project: 'Studio website', kind: 'subtask', parent: 'Case study pages' };
  assert.deepEqual(tasks.get('The page itself'), {
    by: 'acct-lee',
    task: {
      ...{ ...piece, state: 'todo', title: 'The page itself', assignee: 'acct-nadia', estimate: 16, ai: true },
      ...{ start: '2026-12-14', due: '2026-12-25' },
    },
    ...{ said: [], moved: { state: 'progress', comment: 'The layout is agreed' } },
  });
  assert.deepEqual(tasks.get('Page layout'), {
    by: 'acct-lee',
    task: {
      ...{ ...piece, state: 'done', title: 'Page layout', assignee: 'acct-lee', estimate: 12, remaining: 0 },
      ...{ start: '2026-12-07', due: '2026-12-11' },
    },
    ...{ said: [], moved: null, days: { began: '2026-12-07', closed: '2026-12-11', comment: BEFORE } },
  });
  assert.deepEqual(tasks.get('Words of the first three cases'), {
    by: 'acct-pm',
    task: {
      ...{ ...piece, state: 'todo', title: 'Words of the first three cases', assignee: 'acct-sofia', estimate: 10 },
      ...{ start: '2026-12-21', due: '2027-01-01' },
    },
    ...{ said: [], moved: null },
  });
});

test('the second milestone: an article that waits for an answer', () => {
  const tasks = onFriday();
  const project = 'Studio website';
  const labels = ['Writing'];
  assert.deepEqual(tasks.get('Studio blog is open'), {
    by: 'acct-pm',
    task: {
      ...{ project, state: 'todo', title: 'Studio blog is open', kind: 'epic', owner: 'acct-sofia' },
      ...{ start: '2027-01-11', due: '2027-02-12' },
    },
    ...{ said: [], moved: null },
  });
  assert.deepEqual(tasks.get('First article: how a brand book is made'), {
    by: 'acct-sofia',
    task: {
      ...{ project, state: 'blocked', title: 'First article: how a brand book is made', kind: 'task' },
      ...{ parent: 'Studio blog is open', blockedNote: 'The client has not said yes to being named' },
      ...{ assignee: 'acct-sofia', start: '2027-01-11', due: '2027-01-22', labels },
    },
    ...{ said: [], moved: null },
  });
});

test('the work of the second milestone given up says why, and is of the lowest priority', () => {
  const [project, comment] = ['Studio website', 'The blog comes first; we come back to it in the spring'];
  const tasks = onFriday();
  assert.deepEqual(tasks.get('Newsletter sign-up'), {
    by: 'acct-pm',
    task: {
      ...{ project, state: 'todo', title: 'Newsletter sign-up', kind: 'story', parent: 'Studio blog is open' },
      ...{ priority: 'low', labels: ['Writing'] },
    },
    ...{ said: [], moved: { state: 'canceled', comment } },
  });
});

test('a call waits for a defect and ends with the page, which waited for its layout; an article came from a client’s book', () => {
  const [call, defect] = ['A visitor books a call', 'Contact form loses the phone number'];
  const [page, article] = ['The page itself', 'First article: how a brand book is made'];
  assert.deepEqual(STUDIO_LINKS, [
    { by: 'acct-theo', kind: 'startAfterEnd', from: call, to: defect },
    { by: 'acct-lee', kind: 'startAfterEnd', from: page, to: 'Page layout' },
    { by: 'acct-omar', kind: 'endAfterEnd', from: call, to: page },
    { by: 'acct-sofia', kind: 'cameFrom', from: article, to: 'DEMO-210' },
    { by: 'acct-pm', kind: 'related', from: 'Newsletter sign-up', to: defect },
  ]);
});

test.each(['2026-12-18', '2027-06-01', '2029-03-15'])(
  'VH-834: on %s every link of the studio is between two of its tasks, but for one to a client’s finished brand book',
  (day) => {
    const own = studioOwnTasks(day).flatMap(({ task }) => (task.kind === 'epic' ? [] : [task.title]));
    const others = STUDIO_LINKS.flatMap(({ from, to }) => [from, to]).filter((name) => !own.includes(name));
    const books = workOn(day).filter(({ item }) => others.includes(item.key));
    assert.deepEqual(
      [others, books.map(({ item }) => [item.title, item.type, item.cat])],
      [['DEMO-210'], [['Brand book', 'task', 'done']]],
    );
  },
);

test('the days are counted from the Monday of the week the day is in, a Sunday’s the one before it', () => {
  const starts = ['2026-12-20', '2026-12-21'].map(
    (day) => studioOwnTasks(day).find(({ task }) => task.title === 'The page itself')?.task.start,
  );
  assert.deepEqual(starts, ['2026-12-14', '2026-12-21']);
});
