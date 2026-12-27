// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** One change of the statuses and types, from GanttApp's lists and the entry its form was opened on to what the server is asked. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { makeLumenWork, makeWorkStatus, makeWorkType } from '@vikha/domain/testing';
import { workAsked, type WindowWork, type WindowWorkChange } from '../../../src/application/workChange.ts';

/** What is asked of the server for this change, Lumen Works' lists having these after it. */
function askedFor(
  change: Pick<WindowWorkChange, 'action' | 'list' | 'id' | 'to' | 'seen'>,
  lists: Partial<WindowWork> = {},
): unknown {
  return workAsked({ ...makeLumenWork(), ...lists }, { comment: '', summary: 's', ...change });
}

void test('AC1: an added status is asked for by its name and meaning alone, an accented letter spelt one way', () => {
  const statuses = [makeWorkStatus({ id: 's2', name: 'Prépa'.normalize('NFD'), means: 'backlog' })];
  assert.deepEqual(askedFor({ action: 'work.add', list: 'statuses', id: 's2', seen: null }, { statuses }), {
    action: 'work.add',
    list: 'statuses',
    entry: { name: 'Prépa'.normalize('NFC'), means: 'backlog' },
  });
});

void test('AC2: an added type is asked for with its level and the statuses it goes through, or every one', () => {
  const some = makeWorkType({ id: 't2', name: 'Prépa'.normalize('NFD'), level: 'sub', statuses: ['ideas', 'cut'] });
  const types = [some, makeWorkType({ id: 't3' })];
  assert.deepEqual(
    ['t2', 't3'].map((id) => askedFor({ action: 'work.add', list: 'types', id, seen: null }, { types })),
    [
      {
        action: 'work.add',
        list: 'types',
        entry: { name: 'Prépa'.normalize('NFC'), level: 'sub', statuses: ['ideas', 'cut'] },
      },
      { action: 'work.add', list: 'types', entry: { name: 'Research', level: 'task', statuses: null } },
    ],
  );
});

void test('#775: an edit carries the entry as its form was opened on it, never a type’s level nor what the type means', () => {
  const [status, type] = [makeWorkStatus(), makeWorkType({ statuses: ['ideas', 'aired'] })];
  const statuses = [makeWorkStatus({ name: null, means: 'blocked' })];
  const types = [makeWorkType({ name: 'Montage', statuses: ['cut', 'aired'] })];
  const { id } = type;
  assert.deepEqual(
    [
      askedFor({ action: 'work.edit', list: 'statuses', id: status.id, seen: status }, { statuses }),
      askedFor({ action: 'work.edit', list: 'types', id, seen: { ...type, means: 'work' } }, { types }),
    ],
    [
      { action: 'work.edit', list: 'statuses', was: status, entry: { name: null, means: 'blocked' } },
      { action: 'work.edit', list: 'types', was: type, entry: { name: 'Montage', statuses: ['cut', 'aired'] } },
    ],
  );
});

void test('AC4: a removal carries the entry as opened and says where its tasks go, nowhere when there are none', () => {
  const [status, type] = [makeWorkStatus(), makeWorkType()];
  const removal = (list: 'statuses' | 'types', to?: string | null): unknown => {
    const seen = list === 'types' ? type : status;
    return askedFor({ action: 'work.remove', list, id: seen.id, seen, ...(to === undefined ? {} : { to }) });
  };
  assert.deepEqual(
    [removal('statuses', 'cut'), removal('statuses'), removal('types', 'shoot'), removal('types', null)],
    [
      { action: 'work.remove', list: 'statuses', was: status, to: 'cut' },
      { action: 'work.remove', list: 'statuses', was: status, to: null },
      { action: 'work.remove', list: 'types', was: type, to: 'shoot' },
      { action: 'work.remove', list: 'types', was: type, to: null },
    ],
  );
});

void test('nothing is asked for an entry the lists do not hold, or a change that does not say what the entry was', () => {
  const [status, type] = [makeWorkStatus({ id: 'cut' }), makeWorkType({ id: 'shoot' })];
  const field = { id: 'cut', name: 'Client', kind: 'text', types: null } as const;
  const asked = [
    askedFor({ action: 'work.add', list: 'statuses', id: 'nowhere', seen: null }),
    askedFor({ action: 'work.add', list: 'types', id: 'nowhere', seen: null }),
    askedFor({ action: 'work.edit', list: 'statuses', id: 'cut' }),
    askedFor({ action: 'work.edit', list: 'statuses', id: 'cut', seen: type }),
    askedFor({ action: 'work.edit', list: 'statuses', id: 'cut', seen: field }),
    askedFor({ action: 'work.edit', list: 'types', id: 'shoot', seen: null }),
    askedFor({ action: 'work.edit', list: 'types', id: 'shoot', seen: status }),
    askedFor({ action: 'work.remove', list: 'statuses', id: 'cut', seen: null }),
    askedFor({ action: 'work.remove', list: 'types', id: 'shoot', seen: null }),
    askedFor({ action: 'work.remove', list: 'statuses', id: 'cut', seen: type }),
  ];
  assert.deepEqual(
    asked,
    Array.from({ length: 10 }, () => null),
  );
});

void test('nothing is asked for a field of the workspace’s own, which the server does not keep', () => {
  const seen = makeWorkStatus({ id: 'cut' });
  assert.equal(askedFor({ action: 'work.remove', list: 'fields', id: 'cut', seen }), null);
});
