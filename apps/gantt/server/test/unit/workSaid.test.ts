// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A change to the statuses and types said in words: whom each word means in the lists held then, and a word that means
 * nobody, or more than one, refused with what there is.
 */
import assert from 'node:assert/strict';
import { USUAL_WORK, workWith, type WorkLists } from '@vikha/domain';
import { test } from 'vitest';
import { WorkRefusedError } from '../../src/domain/changingWork.ts';
import { RefusedError } from '../../src/domain/recording.ts';
import { workSaid, type WorkSaid } from '../../src/domain/workSaid.ts';
import { makeMilestone } from '../planning.ts';
import { makeLumenWork, makeWorkStatus, makeWorkType, statusCalled, typeCalled } from '../work.ts';

/** What the change makes of the lists of a workspace with no tasks, an entry it adds under `new-1`. */
function made(held: WorkLists, said: WorkSaid): ReturnType<typeof workSaid> {
  return workSaid(held, said, { items: [], seen: [], id: 'new-1' });
}

/** The field and the kind of a refusal by the rules of the lists, then its name and its words; nothing when it is kept. */
function refusalOf(held: WorkLists, said: WorkSaid): unknown {
  try {
    made(held, said);
  } catch (error: unknown) {
    if (error instanceof WorkRefusedError) return [error.field, error.kind, error.message];
    return error instanceof Error ? [error.name, error.message] : error;
  }
  return null;
}

/** The status said to be renamed. */
function renamed(entry: string, name: string) {
  return { action: 'work.edit', list: 'statuses', entry, name } as const;
}

test('a starting entry nobody renamed is meant by its id and by the page’s English word for it', () => {
  const statuses = ['To Do', 'in progress', 'In Review', 'Blocked', 'done', 'Canceled'].map(
    (word) => made(USUAL_WORK, renamed(word, 'Other')).about,
  );
  const types = ['Milestone epic', 'Epic', 'story', 'Task', 'Bug', 'Sub-task', 'subtask'].map(
    (entry) => made(USUAL_WORK, { action: 'work.edit', list: 'types', entry, name: 'Other' }).about,
  );
  assert.deepEqual(
    [statuses, types],
    [
      ['todo', 'progress', 'review', 'blocked', 'done', 'canceled'],
      ['epic', 'epic', 'story', 'task', 'bug', 'subtask', 'subtask'],
    ],
  );
});

test('AC3: a starting status is no longer meant by its English word once it is renamed', () => {
  const held = workWith(USUAL_WORK, {
    list: 'statuses',
    entry: makeWorkStatus({ id: 'todo', name: 'Pitches', means: 'todo' }),
  });
  assert.equal(made(held, renamed('todo', 'Ideas')).about, 'todo');
  assert.deepEqual(refusalOf(held, renamed('To Do', 'Ideas')), [
    'RefusedError',
    'No status is called «To Do». There are: «Pitches» (todo), «In Progress» (progress), «In Review» (review), «blocked» (blocked), «done» (done), «canceled» (canceled)',
  ]);
});

test('a word that is one status’s id and another’s name means neither, and each is still meant by its other word', () => {
  const lumen = makeLumenWork();
  const held = { ...lumen, statuses: [...lumen.statuses, makeWorkStatus({ id: 'checked', name: 'CUT' })] };
  const there = '«Ideas» (ideas), «In the cut» (cut), «Aired» (aired), «CUT» (checked)';
  assert.deepEqual(
    [
      refusalOf(held, renamed('cut', 'Other')),
      made(held, renamed('In the cut', 'Other')).about,
      made(held, renamed('checked', 'Other')).about,
    ],
    [
      ['RefusedError', `More than one status is called «cut»: use its other name or its id. There are: ${there}`],
      'cut',
      'checked',
    ],
  );
});

test('an unknown type, an unknown status of a type and a place its tasks cannot go to are each refused by name', () => {
  const lumen = makeLumenWork();
  const statuses = '«Ideas» (ideas), «In the cut» (cut), «Aired» (aired)';
  const roomy = { ...lumen, types: [...lumen.types, makeWorkType({ id: 'interview', name: 'Interview' })] };
  assert.deepEqual(
    [
      refusalOf(lumen, { action: 'work.remove', list: 'types', entry: 'Trip' }),
      refusalOf(lumen, { action: 'work.remove', list: 'statuses', entry: 'Trip' }),
      refusalOf(lumen, { action: 'work.edit', list: 'types', entry: 'Trip' }),
      refusalOf(lumen, { action: 'work.edit', list: 'types', entry: 'shoot', statuses: ['Ideas', 'Trip'] }),
      refusalOf(lumen, { action: 'work.remove', list: 'statuses', entry: 'cut', to: 'cut' }),
      refusalOf(roomy, { action: 'work.remove', list: 'types', entry: 'shoot', to: 'epic' }),
    ],
    [
      'No type is called «Trip». There are: «Milestone epic» (epic), «Shoot» (shoot), «Sub-task» (subtask)',
      `No status is called «Trip». There are: ${statuses}`,
      'No type is called «Trip». There are: «Milestone epic» (epic), «Shoot» (shoot), «Sub-task» (subtask)',
      `No status is called «Trip». There are: ${statuses}`,
      'No status its tasks may go to is called «cut». There are: «Ideas» (ideas), «Aired» (aired)',
      'No type its tasks may go to is called «epic». There are: «Interview» (interview)',
    ].map((words) => ['RefusedError', words]),
  );
});

test('AC5: a name a starting entry is shown by is taken, for one added and for one renamed', () => {
  const taken = ['name', 'taken', 'Another one in this list has this name'];
  const edit = { action: 'work.edit', list: 'types', entry: 'bug', name: 'Sub-task' } as const;
  assert.deepEqual(
    [
      refusalOf(USUAL_WORK, { action: 'work.add', list: 'statuses', name: 'in review', means: 'review' }),
      refusalOf(USUAL_WORK, { action: 'work.add', list: 'types', name: 'Story', level: 'task', statuses: null }),
      refusalOf(USUAL_WORK, renamed('done', 'To Do')),
      refusalOf(USUAL_WORK, edit),
    ],
    [taken, taken, taken, taken],
  );
});

test('a starting entry given the word it is shown by stays unnamed, so each reader still sees it in their language', () => {
  const { work, summary } = made(USUAL_WORK, { ...renamed('todo', 'to do'), means: 'backlog' });
  const type = made(USUAL_WORK, { action: 'work.edit', list: 'types', entry: 'epic', name: 'milestone EPIC' });
  assert.deepEqual(
    [statusCalled(work, 'todo'), type.work, type.summary, summary],
    [
      makeWorkStatus({ id: 'todo', name: null, means: 'backlog' }),
      USUAL_WORK,
      null,
      'Changed the status «todo»: it means «backlog» now',
    ],
  );
});

test('one with a name of its own may be called by its own id, or by the same name in other letters', () => {
  const lumen = makeLumenWork();
  assert.deepEqual(
    [
      statusCalled(made(lumen, renamed('In the cut', 'cut')).work, 'cut').name,
      statusCalled(made(lumen, renamed('cut', 'IN THE CUT')).work, 'cut').name,
    ],
    ['cut', 'IN THE CUT'],
  );
});

test('what an edit leaves out stays, and one that says nothing leaves no line', () => {
  const lumen = makeLumenWork();
  const nothing = [
    made(lumen, { action: 'work.edit', list: 'statuses', entry: 'cut' }),
    made(lumen, { action: 'work.edit', list: 'types', entry: 'shoot' }),
  ];
  const named = made(lumen, { action: 'work.edit', list: 'types', entry: 'shoot', name: 'Filming' });
  assert.deepEqual(
    [nothing.map(({ work, summary }) => [work, summary]), typeCalled(named.work, 'shoot')],
    [
      [
        [lumen, null],
        [lumen, null],
      ],
      makeWorkType({ id: 'shoot', name: 'Filming', statuses: ['ideas', 'aired'] }),
    ],
  );
});

/** Why «Testing» is not removed for one who sees this many of its three tasks. */
function whyKept(sees: number): unknown {
  const own = makeWorkStatus();
  const held = { ...USUAL_WORK, statuses: [...USUAL_WORK.statuses, own] };
  const items = ['LW-1', 'LW-2', 'LW-3'].map((key) => makeMilestone({ key, state: own.id }));
  const said = { action: 'work.remove', list: 'statuses', entry: own.id } as const;
  try {
    workSaid(held, said, { items, seen: items.slice(0, sees), id: 'new-1' });
  } catch (error: unknown) {
    return error instanceof Error ? /has tasks \((?<many>[^)]*)\)/u.exec(error.message)?.groups?.['many'] : error;
  }
  return null;
}

test('tasks one does not see keep a status too, and are told of with no number', () => {
  assert.deepEqual([3, 2, 0].map(whyKept), ['3', '2 you see, and more', 'none you see']);
});

/** Two bugs, and the bug said to be removed over a reading of them, each with an answer of its own. */
function bugGone(...answers: { readonly to: string; readonly status?: string }[]): ReturnType<typeof workSaid> {
  const items = ['ACME-1', 'ACME-2'].map((key) => makeMilestone({ key, kind: 'bug' }));
  const each = answers.map((one, at) => ({ task: `ACME-${String(at + 1)}`, ...one }));
  const said = { action: 'work.remove', list: 'types', entry: 'Bug', ...{ each, mark: 'read' } } as const;
  const held = { ...USUAL_WORK, types: [...USUAL_WORK.types, makeWorkType({ statuses: ['todo', 'done'] })] };
  return workSaid(held, said, { items, seen: items, id: 'new-1' });
}

test('#821 AC2: with an answer for every task none is needed for all, and each is meant by its name', () => {
  const { to, each, mark } = bugGone({ to: 'Story' }, { to: 'Research', status: 'To Do' });
  assert.deepEqual([to, mark], [undefined, 'read']);
  assert.deepEqual(each, { 'ACME-1': { to: 'story' }, 'ACME-2': { to: 'own-type', state: 'todo' } });
  const through = 'No status of «Research» is called «blocked». There are: «To Do» (todo), «done» (done)';
  assert.throws(() => bugGone({ to: 'Research', status: 'blocked' }), new RefusedError(through));
  assert.equal(bugGone({ to: 'Story', status: 'Blocked' }).each?.['ACME-1']?.state, 'blocked');
});

test('#821 AC4: an agent’s removal is asked of the types with the status said in its place, over a reading or not', () => {
  const shipped = makeWorkStatus({ id: 'shipped', name: 'Shipped', means: 'done' });
  const held = { statuses: [...USUAL_WORK.statuses, shipped], types: [makeWorkType({ statuses: ['todo', 'done'] })] };
  const gone = { action: 'work.remove', list: 'statuses', entry: 'done' } as const;
  const stuck = ['id', 'type', 'A type goes through it and could not start or finish without it'];
  const through = [{ mark: 'read' }, {}].map(
    (over) => made(held, { ...gone, to: 'Shipped', ...over }).work.types[0]?.statuses,
  );
  const taken = ['todo', 'shipped'];
  assert.deepEqual([through, refusalOf(held, gone)], [[taken, taken], stuck]);
});

test('AC5: the only type of its level is said to be the last one, wherever its tasks are said to go', () => {
  const last = 'It is the last one: tasks need a status to start with, one to finish with, and a type on every level';
  const gone = { action: 'work.remove', list: 'types', entry: 'epic' } as const;
  const each = [{ task: 'ACME-1', to: 'Story' }];
  assert.deepEqual(
    [gone, { ...gone, to: 'Story' }, { ...gone, each, mark: 'read' }].map((said) => refusalOf(USUAL_WORK, said)),
    Array.from({ length: 3 }, () => ['id', 'last', last]),
  );
});
