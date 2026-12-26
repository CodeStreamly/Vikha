// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * One change of the statuses and types, from GanttApp's lists to what the server is asked, and from the server's answer
 * to the lists as shown.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { WorkAsked } from '@vikha/domain';
import { entryCalled, makeLumenWork, makeWorkStatus, makeWorkType } from '@vikha/domain/testing';
import {
  workAsked,
  workKept,
  workShown,
  type WindowWork,
  type WindowWorkChange,
} from '../../../src/application/workChange.ts';

/** What the page made up an id for: «s1» is the server's «own-status», «t1» its «edit». */
const IDS = new Map([
  ['s1', 'own-status'],
  ['t1', 'edit'],
]);

/** What is asked of the server, over Lumen Works' lists with «Testing» and «Edit», for a change in these window lists. */
function askedFor(
  change: Pick<WindowWorkChange, 'action' | 'list' | 'id' | 'to'>,
  lists: Partial<WindowWork> = {},
): unknown {
  const lumen = makeLumenWork();
  const statuses = [...lumen.statuses, makeWorkStatus()];
  const types = [...lumen.types, makeWorkType({ id: 'edit', name: 'Edit', statuses: ['ideas', 'aired'] })];
  const told = { comment: '', summary: 's', ...change };
  const wanted = { work: { ...lumen, ...lists }, change: told, idOf: (id: string) => IDS.get(id) ?? id };
  return workAsked({ statuses, types }, wanted);
}

void test('AC1: an added status is asked for by its name and meaning alone, an accented letter spelt one way', () => {
  const statuses = [makeWorkStatus({ id: 's2', name: 'Prépa'.normalize('NFD'), means: 'backlog' })];
  assert.deepEqual(askedFor({ action: 'work.add', list: 'statuses', id: 's2' }, { statuses }), {
    action: 'work.add',
    list: 'statuses',
    entry: { name: 'Prépa'.normalize('NFC'), means: 'backlog' },
  });
});

void test('AC2: an added type is asked for with its level and the server’s ids of its statuses, or every one', () => {
  const some = makeWorkType({ id: 't2', name: 'Prépa'.normalize('NFD'), level: 'sub', statuses: ['ideas', 's1'] });
  const types = [some, makeWorkType({ id: 't3' })];
  assert.deepEqual(
    ['t2', 't3'].map((id) => askedFor({ action: 'work.add', list: 'types', id }, { types })),
    [
      {
        action: 'work.add',
        list: 'types',
        entry: { name: 'Prépa'.normalize('NFC'), level: 'sub', statuses: ['ideas', 'own-status'] },
      },
      { action: 'work.add', list: 'types', entry: { name: 'Research', level: 'task', statuses: null } },
    ],
  );
});

void test('AC3: an edit carries the entry as shown, by the server’s id, and never a type’s level', () => {
  const statuses = [makeWorkStatus({ id: 's1', name: null, means: 'blocked' })];
  const types = [makeWorkType({ id: 't1', name: 'Montage', statuses: ['s1', 'aired'] })];
  assert.deepEqual(
    [
      askedFor({ action: 'work.edit', list: 'statuses', id: 's1' }, { statuses }),
      askedFor({ action: 'work.edit', list: 'types', id: 't1' }, { types }),
    ],
    [
      { action: 'work.edit', list: 'statuses', was: makeWorkStatus(), entry: { name: null, means: 'blocked' } },
      {
        action: 'work.edit',
        list: 'types',
        was: makeWorkType({ id: 'edit', name: 'Edit', statuses: ['ideas', 'aired'] }),
        entry: { name: 'Montage', statuses: ['own-status', 'aired'] },
      },
    ],
  );
});

void test('AC4: a removal says where the tasks go by the server’s id, and nowhere when there are none', () => {
  const was = makeWorkType({ id: 'edit', name: 'Edit', statuses: ['ideas', 'aired'] });
  assert.deepEqual(
    [
      askedFor({ action: 'work.remove', list: 'statuses', id: 'cut', to: 's1' }),
      askedFor({ action: 'work.remove', list: 'statuses', id: 's1' }),
      askedFor({ action: 'work.remove', list: 'types', id: 't1', to: 'shoot' }),
      askedFor({ action: 'work.remove', list: 'types', id: 'shoot', to: 't1' }),
      askedFor({ action: 'work.remove', list: 'types', id: 't1', to: null }),
    ],
    [
      { action: 'work.remove', list: 'statuses', was: makeLumenWork().statuses[1], to: 'own-status' },
      { action: 'work.remove', list: 'statuses', was: makeWorkStatus(), to: null },
      { action: 'work.remove', list: 'types', was, to: 'shoot' },
      { action: 'work.remove', list: 'types', was: entryCalled(makeLumenWork(), 'types', 'shoot'), to: 'edit' },
      { action: 'work.remove', list: 'types', was, to: null },
    ],
  );
});

void test('nothing is asked for an entry that the lists shown, or GanttApp’s own, do not hold', () => {
  const [statuses, types] = [[makeWorkStatus({ id: 'gone' })], [makeWorkType({ id: 'gone' })]];
  const lists = ['statuses', 'types'] as const;
  const asked = lists.flatMap((list) => [
    askedFor({ action: 'work.edit', list, id: 'gone' }, { statuses, types }),
    askedFor({ action: 'work.edit', list, id: list === 'types' ? 't1' : 's1' }),
    askedFor({ action: 'work.remove', list, id: 'gone' }),
    askedFor({ action: 'work.add', list, id: 'nowhere' }),
  ]);
  assert.deepEqual(
    asked,
    Array.from({ length: 8 }, () => null),
  );
});

/** «Testing» asked for, and the type «Research» asked for. */
const ADDED: readonly WorkAsked[] = [
  { action: 'work.add', list: 'statuses', entry: { name: 'Testing', means: 'review' } },
  { action: 'work.add', list: 'types', entry: { name: 'Research', level: 'task', statuses: null } },
];

/** «In the cut» asked to be called «Montage», and «Research» to be called «Filming». */
function makeEdits(): readonly WorkAsked[] {
  const { statuses } = makeLumenWork();
  return statuses.slice(1, 2).flatMap((was): WorkAsked[] => [
    { action: 'work.edit', list: 'statuses', was, entry: { name: 'Montage', means: 'progress' } },
    { action: 'work.edit', list: 'types', was: makeWorkType(), entry: { name: 'Filming', statuses: null } },
  ]);
}

void test('what an addition left is found by its name, what an edit left by its id, and what is not there not at all', () => {
  const lumen = makeLumenWork();
  const kept = { ...lumen, types: [...lumen.types, makeWorkType()] };
  const withTesting = { ...kept, statuses: [...kept.statuses, makeWorkStatus({ id: 'server-1' })] };
  const found = (lists: typeof kept, asked: readonly WorkAsked[]) => asked.map((one) => workKept(lists, one));
  const [cut, research] = [kept.statuses[1], { list: 'types', entry: makeWorkType() }];
  assert.deepEqual(found(withTesting, ADDED), [
    { list: 'statuses', entry: makeWorkStatus({ id: 'server-1' }) },
    research,
  ]);
  assert.deepEqual(found(kept, makeEdits()), [{ list: 'statuses', entry: cut }, research]);
  assert.deepEqual(found({ statuses: [], types: [] }, [...ADDED, ...makeEdits()]), [null, null, null, null]);
});

void test('the lists shown take the one change made: the entry kept, or a removal, which leaves nothing by its id', () => {
  const lumen = makeLumenWork();
  const shown = { ...lumen, types: [makeWorkType({ statuses: ['ideas', 'cut', 'aired'] })] };
  const removals = lumen.statuses
    .slice(1, 2)
    .map((was): WorkAsked => ({ action: 'work.remove', list: 'statuses', was, to: null }));
  removals.push({ action: 'work.remove', list: 'types', was: makeWorkType(), to: null });
  assert.deepEqual(
    removals.map((asked) => workKept(shown, asked)),
    [null, null],
  );
  assert.deepEqual(
    removals.map((asked) => workShown(shown, asked, null)),
    [
      { statuses: [lumen.statuses[0], lumen.statuses[2]], types: [makeWorkType({ statuses: ['ideas', 'aired'] })] },
      { statuses: lumen.statuses, types: [] },
    ],
  );
});

void test('an added entry the answer holds stands with the ones of its meaning, one it does not hold changes nothing', () => {
  const testing = { list: 'statuses', entry: makeWorkStatus() } as const;
  const lumen = makeLumenWork();
  const after = [testing, null].flatMap((entry) =>
    ADDED.slice(0, 1).map((add) => workShown(lumen, add, entry).statuses),
  );
  assert.deepEqual(
    after.map((statuses) => statuses.map(({ id }) => id)),
    [
      ['ideas', 'cut', 'own-status', 'aired'],
      ['ideas', 'cut', 'aired'],
    ],
  );
});
