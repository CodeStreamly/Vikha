// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * One change to the statuses and types a workspace's tasks have: made to what is held now, refused with its kind when
 * work could not go on after it, and told in the history by what the entry was called before.
 *
 * @remarks
 * The starting entries are a workspace's own as any other is, so the same is asked of lists that kept none of them.
 */
import assert from 'node:assert/strict';
import { USUAL_WORK, workWith, type WorkAsked, type WorkLists } from '@vikha/domain';
import { test } from 'vitest';
import { workChanged } from '../../src/domain/changingWork.ts';
import { ConflictError } from '../../src/domain/conflict.ts';
import {
  makeLumenWork,
  makeStatusAdded,
  makeStatusEdited,
  makeStatusRemoved,
  makeTypeAdded,
  makeTypeEdited,
  makeTypeRemoved,
  makeWorkStatus,
  makeWorkType,
  statusCalled,
  typeCalled,
} from '../work.ts';

/** The lists after these changes one by one, each made to what the one before left; an added entry is `new-1`... */
function after(held: WorkLists, ...changes: readonly ((now: WorkLists) => WorkAsked)[]): WorkLists {
  return changes.reduce((now, ask, at) => workChanged(now, ask(now), `new-${String(at + 1)}`).work, held);
}

/** The usual lists with «Testing» and «Research», the second through three statuses. */
function makeGrown(): WorkLists {
  const statuses = ['todo', 'own-status', 'done'];
  const withStatus = workWith(USUAL_WORK, { list: 'statuses', entry: makeWorkStatus() });
  return workWith(withStatus, { list: 'types', entry: makeWorkType({ statuses }) });
}

/** The field, the kind and the type a change is refused with. */
function refusalOf(held: WorkLists, asked: WorkAsked): unknown[] {
  try {
    workChanged(held, asked, 'new-1');
  } catch (error: unknown) {
    assert.ok(error instanceof Error);
    return ['field', 'kind', 'type', 'message'].map((key): unknown => Reflect.get(error, key));
  }
  return [];
}

test('AC1: a status added stands among those that mean the same, under the id given, and the history names it', () => {
  const { work, summary } = workChanged(USUAL_WORK, makeStatusAdded({}), 'new-1');
  assert.deepEqual(
    [work.statuses.map(({ id }) => id), statusCalled(work, 'new-1'), work.types, summary],
    [
      ['todo', 'progress', 'review', 'new-1', 'blocked', 'done', 'canceled'],
      makeWorkStatus({ id: 'new-1' }),
      USUAL_WORK.types,
      'Added the status «Testing»',
    ],
  );
});

test('AC2: a type added stands on its level and goes through the statuses chosen', () => {
  const statuses = ['todo', 'done'];
  const { work, summary } = workChanged(USUAL_WORK, makeTypeAdded({ level: 'over', statuses }), 'new-1');
  assert.deepEqual(
    [work.types.map(({ id }) => id), typeCalled(work, 'new-1'), work.statuses, summary],
    [
      ['epic', 'new-1', 'story', 'task', 'bug', 'subtask'],
      makeWorkType({ id: 'new-1', level: 'over', statuses }),
      USUAL_WORK.statuses,
      'Added the type «Research»',
    ],
  );
});

test('AC3: a renamed entry keeps its id, its meaning and its place, and the history keeps what it was called', () => {
  const held = makeGrown();
  const status = workChanged(held, makeStatusEdited(makeWorkStatus(), { name: 'QA' }), 'unused');
  const type = workChanged(held, makeTypeEdited(typeCalled(held, 'story'), { name: 'Feature' }), 'unused');
  assert.deepEqual(
    [statusCalled(status.work, 'own-status'), typeCalled(type.work, 'story'), type.work.types.map(({ id }) => id)],
    [
      makeWorkStatus({ name: 'QA' }),
      { ...typeCalled(USUAL_WORK, 'story'), name: 'Feature' },
      held.types.map(({ id }) => id),
    ],
  );
  assert.deepEqual(
    [status.summary, type.summary],
    ['Renamed the status «Testing» to «QA»', 'Renamed the type «story» to «Feature»'],
  );
});

test('AC3: a name taken off a starting entry gives it back its word in the history', () => {
  const held = workWith(USUAL_WORK, { list: 'types', entry: { ...typeCalled(USUAL_WORK, 'bug'), name: 'Defect' } });
  const { work, summary } = workChanged(held, makeTypeEdited(typeCalled(held, 'bug'), { name: '' }), 'unused');
  assert.deepEqual([work, summary], [USUAL_WORK, 'Renamed the type «Defect» to «bug»']);
});

test('AC1 AC2: another meaning and other statuses are kept, and the history says which', () => {
  const held = makeGrown();
  const status = workChanged(held, makeStatusEdited(makeWorkStatus(), { means: 'waiting' }), 'unused');
  const type = workChanged(held, makeTypeEdited(typeCalled(held, 'own-type'), { statuses: null }), 'unused');
  assert.deepEqual(
    [
      statusCalled(status.work, 'own-status').means,
      typeCalled(type.work, 'own-type').statuses,
      status.summary,
      type.summary,
    ],
    [
      ...['waiting', null, 'Changed the status «Testing»: it means «waiting» now'],
      'Changed the type «Research»: its tasks go through every status now',
    ],
  );
});

test('AC3: a save that changes the name and more tells both in one line', () => {
  const held = makeGrown();
  const [status, type] = [makeWorkStatus(), typeCalled(held, 'own-type')];
  const told = [
    makeStatusEdited(status, { name: 'With the client', means: 'waiting' }),
    makeTypeEdited(type, { name: 'Study', statuses: ['todo', 'done'] }),
    makeTypeEdited(type, { name: 'Study', statuses: ['done', 'own-status', 'todo'] }),
  ].map((asked) => workChanged(held, asked, 'unused').summary);
  assert.deepEqual(told, [
    'Renamed the status «Testing» to «With the client»: it means «waiting» now',
    'Renamed the type «Research» to «Study»: its tasks go through other statuses now',
    'Renamed the type «Research» to «Study»',
  ]);
});

test('a save that changes nothing leaves the lists as held and has no line, whatever order the statuses come in', () => {
  const held = makeGrown();
  const type = typeCalled(held, 'own-type');
  const saved = [
    makeStatusEdited(makeWorkStatus(), { name: ' Testing ' }),
    makeStatusEdited(statusCalled(held, 'todo'), { name: '' }),
    makeTypeEdited(type, { statuses: ['done', 'todo', 'own-status'] }),
  ].map((asked) => workChanged(held, asked, 'unused'));
  assert.deepEqual(
    saved.flatMap(({ work, summary, about }) => [work === held, summary, about]),
    [...[true, null, 'own-status'], ...[true, null, 'todo'], ...[true, null, 'own-type']],
  );
});

test('AC4: a removed entry is gone, from the types that named it too, and the history says where its tasks go', () => {
  const held = makeGrown();
  const status = workChanged(held, makeStatusRemoved(makeWorkStatus(), 'progress'), 'unused');
  const type = workChanged(held, makeTypeRemoved(typeCalled(held, 'bug'), 'own-type'), 'unused');
  assert.deepEqual(
    [status.work.statuses, typeCalled(status.work, 'own-type').statuses, status.summary],
    [USUAL_WORK.statuses, ['todo', 'done'], 'Removed the status «Testing»; its tasks go to «progress»'],
  );
  assert.deepEqual([status.to, type.to], ['progress', 'own-type']);
  assert.deepEqual(
    [type.work.types.map(({ id }) => id), type.summary],
    [['epic', 'story', 'task', 'own-type', 'subtask'], 'Removed the type «bug»; its tasks go to «Research»'],
  );
});

test('AC4: an entry no task is kept under goes with nowhere named', () => {
  const { summary, about, to } = workChanged(makeGrown(), makeStatusRemoved(makeWorkStatus()), 'unused');
  assert.deepEqual([summary, about, to], ['Removed the status «Testing»', 'own-status', undefined]);
});

test('AC5: a name that is empty or taken is refused as the field it is asked by', () => {
  const held = makeGrown();
  const taken = ['name', 'taken', null, 'Another one in this list has this name'];
  assert.deepEqual(
    [
      refusalOf(held, makeStatusAdded({ name: ' ' })),
      refusalOf(held, makeTypeAdded({ name: 'research' })),
      refusalOf(held, makeStatusEdited(statusCalled(held, 'todo'), { name: 'TESTING' })),
    ],
    [['name', 'empty', null, 'It needs a name'], taken, taken],
  );
});

test('AC5: a type work could not finish in is refused', () => {
  const refused = ['statuses', 'ends', null, 'Work must be able to start and to finish in the statuses of a type'];
  const held = makeGrown();
  assert.deepEqual(
    [
      refusalOf(held, makeTypeAdded({ name: 'Idea', statuses: ['todo'] })),
      refusalOf(held, makeTypeEdited(typeCalled(held, 'own-type'), { statuses: ['done'] })),
    ],
    [refused, refused],
  );
});

test('AC5: the last status to start or finish with and the last type of a level stay', () => {
  const last = 'It is the last one: tasks need a status to start with, one to finish with, and a type on every level';
  const lumen = makeLumenWork();
  assert.deepEqual(
    [
      refusalOf(USUAL_WORK, makeStatusRemoved(statusCalled(USUAL_WORK, 'todo'), 'progress')),
      refusalOf(lumen, makeStatusEdited(statusCalled(lumen, 'aired'), { means: 'review' })),
      refusalOf(lumen, makeTypeRemoved(typeCalled(lumen, 'shoot'))),
    ],
    [
      ['id', 'last', null, last],
      ['means', 'last', null, last],
      ['id', 'last', null, last],
    ],
  );
});

test('AC5: a status a type could not do without stays, and the refusal names the type', () => {
  const second = makeWorkStatus({ id: 'shipped', name: 'Shipped', means: 'done' });
  const held = workWith(makeLumenWork(), { list: 'statuses', entry: second });
  const said = 'A type goes through it and could not start or finish without it';
  assert.deepEqual(
    [
      refusalOf(held, makeStatusRemoved(statusCalled(held, 'aired'))),
      refusalOf(held, makeStatusEdited(statusCalled(held, 'aired'), { means: 'progress' })),
    ],
    [
      ['id', 'type', 'shoot', said],
      ['means', 'type', 'shoot', said],
    ],
  );
});

test('two people changing two entries both keep theirs, whatever order a type’s statuses are named in', () => {
  const held = makeGrown();
  const [status, type] = [makeWorkStatus(), typeCalled(held, 'own-type')];
  const read = { ...type, statuses: type.statuses?.toReversed() ?? null };
  const kept = after(
    held,
    () => makeStatusEdited(status, { name: 'QA' }),
    () => makeTypeEdited(read, { name: 'Study' }),
  );
  assert.deepEqual([statusCalled(kept, 'own-status').name, typeCalled(kept, 'own-type').name], ['QA', 'Study']);
});

test('a change of an entry somebody changed or removed meanwhile, or that names one gone, is told to look again', () => {
  const held = makeGrown();
  const status = makeWorkStatus();
  const stale: WorkAsked[] = [
    makeStatusEdited({ ...status, name: 'Before' }, { name: 'QA' }),
    makeStatusRemoved({ ...status, means: 'waiting' }),
    makeStatusRemoved({ ...status, id: 'gone' }),
    makeTypeEdited(makeWorkType(), { name: 'Study' }),
    makeTypeRemoved(makeWorkType({ id: 'gone' })),
    makeTypeAdded({ name: 'Idea', statuses: ['todo', 'done', 'gone'] }),
    makeStatusRemoved(status, 'gone'),
    makeStatusRemoved(status, status.id),
    makeTypeRemoved(typeCalled(held, 'bug'), 'epic'),
  ];
  const answers = stale.map((asked) => {
    try {
      return workChanged(held, asked, 'new-1');
    } catch (error: unknown) {
      return error instanceof ConflictError ? error.message : error;
    }
  });
  const again = 'The statuses and types changed since this page read them. Look at them again, then make your change.';
  assert.deepEqual(
    answers,
    Array.from(stale, () => again),
  );
});

test('a workspace may be left with one type of its own among the tasks: «bug», «story» and «task» are nothing special', () => {
  const kept = after(
    USUAL_WORK,
    () => makeTypeAdded(),
    (now) => makeTypeRemoved(typeCalled(now, 'bug'), 'new-1'),
    (now) => makeTypeRemoved(typeCalled(now, 'story'), 'new-1'),
    (now) => makeTypeRemoved(typeCalled(now, 'task'), 'new-1'),
    (now) => makeTypeEdited(typeCalled(now, 'new-1'), { name: 'Study' }),
  );
  assert.deepEqual(
    kept.types.map(({ id, name }) => [id, name]),
    [
      ['epic', null],
      ['new-1', 'Study'],
      ['subtask', null],
    ],
  );
});

test('a workspace may replace every status it started with, and goes on from its own', () => {
  const kept = after(
    USUAL_WORK,
    () => makeStatusAdded({ name: 'Ideas', means: 'backlog' }),
    () => makeStatusAdded({ name: 'Aired', means: 'done' }),
    ...USUAL_WORK.statuses.map((status) => () => makeStatusRemoved(status, 'new-1')),
    (now) => makeStatusEdited(statusCalled(now, 'new-2'), { name: 'Out' }),
  );
  assert.deepEqual(kept.statuses, [
    { id: 'new-1', name: 'Ideas', means: 'backlog' },
    { id: 'new-2', name: 'Out', means: 'done' },
  ]);
});
