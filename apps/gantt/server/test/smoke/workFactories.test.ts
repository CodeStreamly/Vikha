// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The factories of `test/work.ts`: their defaults written out, an override that changes only its field, and a store
 * that keeps what a change makes with its line.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { workChanged } from '../../src/domain/changingWork.ts';
import { USUAL_KEPT } from '../../src/domain/keptWork.ts';
import { MemoryWork } from '../memoryWork.ts';
import {
  makeMoving,
  makeLumenWork,
  makeRoomyWork,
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
import { makeLumenTasks } from '../workingAgent.ts';

test('a status and a type of the workspace’s own, and Lumen Works’ lists, each with only the given field changed', () => {
  assert.deepEqual(
    [makeWorkStatus(), makeWorkType(), makeWorkStatus({ means: 'done' }), makeWorkType({ level: 'sub' })],
    [
      { id: 'own-status', name: 'Testing', means: 'review' },
      { id: 'own-type', name: 'Research', level: 'task', statuses: null },
      { id: 'own-status', name: 'Testing', means: 'done' },
      { id: 'own-type', name: 'Research', level: 'sub', statuses: null },
    ],
  );
  const lumen = makeLumenWork();
  assert.deepEqual(
    [lumen.statuses.map(({ name }) => name), typeCalled(lumen, 'Shoot'), statusCalled(lumen, 'cut')],
    [
      ['Ideas', 'In the cut', 'Aired'],
      { id: 'shoot', name: 'Shoot', level: 'task', statuses: ['ideas', 'aired'] },
      { id: 'cut', name: 'In the cut', means: 'progress' },
    ],
  );
});

test('the roomy lists are Lumen Works’ with «Pitches» and «Interview», every type going through every status', () => {
  const { statuses, types } = makeRoomyWork();
  assert.deepEqual(
    [statuses.map(({ id }) => id), types.map(({ id, statuses: through }) => [id, through])],
    [
      ['ideas', 'cut', 'aired', 'pitches'],
      [
        ['epic', null],
        ['shoot', null],
        ['subtask', null],
        ['interview', null],
      ],
    ],
  );
});

test('a change is of the entry as it was read, with only what is said of it changed', () => {
  const [status, type] = [makeWorkStatus(), makeWorkType()];
  assert.deepEqual(
    [makeStatusAdded(), makeTypeAdded({ level: 'sub' }), makeStatusEdited(status, { name: 'QA' })],
    [
      { action: 'work.add', list: 'statuses', entry: { name: 'Testing', means: 'review' } },
      { action: 'work.add', list: 'types', entry: { name: 'Research', level: 'sub', statuses: null } },
      { action: 'work.edit', list: 'statuses', was: status, entry: { name: 'QA', means: 'review' } },
    ],
  );
  assert.deepEqual(
    [makeTypeEdited(type, { statuses: ['todo'] }), makeStatusRemoved(status, 'done'), makeTypeRemoved(type)],
    [
      { action: 'work.edit', list: 'types', was: type, entry: { name: 'Research', statuses: ['todo'] } },
      { action: 'work.remove', list: 'statuses', was: status, to: 'done' },
      { action: 'work.remove', list: 'types', was: type, to: null },
    ],
  );
});

test('the store in memory starts with the usual lists, and keeps what a change makes with its line', async () => {
  const store = new MemoryWork();
  const before = await store.read();
  const said = { by: 'pat', comment: 'why' };
  const why = { ...said, moving: makeMoving() };
  const after = await store.change((held, id) => workChanged(held, makeTypeAdded(), id), why);
  assert.deepEqual(
    [before, after, store.lines],
    [USUAL_KEPT, store.lists, [{ ...said, summary: 'Added the type «Research»' }]],
  );
  assert.equal(after.types.find(({ name }) => name === 'Research')?.id, 'new-1');
});

test('the store in memory keeps apart what the example added until a person changes it, and no save of nothing', async () => {
  const store = new MemoryWork();
  const said = { by: 'pat', comment: '', moving: makeMoving() };
  await store.change((held, id) => workChanged(held, makeStatusAdded(), id), { ...said, isExample: true });
  const added = [...store.example];
  const save = makeStatusEdited(makeWorkStatus({ id: 'new-1' }), {});
  const lists = await store.change((held) => workChanged(held, save, 'unused'), said);
  assert.deepEqual([added, [...store.example], store.lines.length, lists], [['new-1'], ['new-1'], 1, store.lists]);
  const rename = makeStatusEdited(makeWorkStatus({ id: 'new-1' }), { name: 'QA' });
  await store.change((held) => workChanged(held, rename, 'unused'), said);
  assert.deepEqual([[...store.example], store.lines.length], [[], 2]);
});

test('Lumen Works has two tasks to start, one done, and one done of another project', () => {
  assert.deepEqual(
    makeLumenTasks().map(({ key, type, status, project }) => [key, type, status, project]),
    [
      ['LW-1', 'task', 'To Do', 'site'],
      ['LW-2', 'story', 'To Do', 'site'],
      ['LW-3', 'epic', 'Done', 'site'],
      ['LW-4', 'subtask', 'Done', 'studio'],
    ],
  );
});
