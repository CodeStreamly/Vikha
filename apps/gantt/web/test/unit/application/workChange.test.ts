// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** One change of the statuses and types, from GanttApp's lists and the entry its form was opened on to what the server is asked. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { TaskAnswer } from '@vikha/domain';
import { makeLumenWork, makePriority, makeWorkStatus, makeWorkType } from '@vikha/domain/testing';
import { ComingLaterError } from '../../../src/application/comingLater.ts';
import type { WindowEntry, WindowWork, WindowWorkChange } from '../../../src/application/windowWork.ts';
import { workAsked } from '../../../src/application/workChange.ts';

/** What is asked of the server for this change, Lumen Works' lists having these after it. */
function askedFor(change: Omit<WindowWorkChange, 'comment' | 'summary'>, lists: Partial<WindowWork> = {}): unknown {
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
  const [{ id }, seen] = [type, { ...type, means: 'work' }];
  assert.deepEqual(
    [
      askedFor({ action: 'work.edit', list: 'statuses', id: status.id, seen: status }, { statuses }),
      askedFor({ action: 'work.edit', list: 'types', id, seen }, { types }),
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
    const was = list === 'types' ? type : status;
    return askedFor({ action: 'work.remove', list, id: was.id, was, ...(to === undefined ? {} : { to }) });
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

/** A removal as the form that showed the tasks sends it: the entry apart, two tasks shown, one with its own answer. */
function shownRemoval(list: 'statuses' | 'types', was: WindowEntry, own: TaskAnswer): unknown {
  const shown = { was, each: { 'LUM-2': own }, seen: ['LUM-1', 'LUM-2'] };
  return askedFor({ action: 'work.remove', list, id: was.id, to: 'ideas', ...shown });
}

void test('AC2: a removal that showed the tasks carries the entry as opened, each own answer and the keys of all shown', () => {
  const [status, type] = [makeWorkStatus(), makeWorkType()];
  const said = { action: 'work.remove', to: 'ideas', seen: ['LUM-1', 'LUM-2'] };
  assert.deepEqual(
    [
      shownRemoval('statuses', status, { to: 'cut', state: 'aired' }),
      shownRemoval('types', type, { to: 'shoot' }),
      shownRemoval('types', type, { to: 'shoot', state: 'aired' }),
    ],
    [
      { ...said, list: 'statuses', was: status, each: { 'LUM-2': { to: 'cut' } } },
      { ...said, list: 'types', was: type, each: { 'LUM-2': { to: 'shoot' } } },
      { ...said, list: 'types', was: type, each: { 'LUM-2': { to: 'shoot', state: 'aired' } } },
    ],
  );
});

void test('AC2: a removal of what nothing has says neither answers nor keys, and the entry no more than the server keeps', () => {
  const type = makeWorkType();
  const was = { ...type, means: 'work' };
  assert.deepEqual(askedFor({ action: 'work.remove', list: 'types', id: type.id, to: null, was }), {
    action: 'work.remove',
    list: 'types',
    was: type,
    to: null,
  });
});

void test('nothing is asked for an entry the lists do not hold, or a change that does not say what the entry was', () => {
  const [status, type] = [makeWorkStatus({ id: 'cut' }), makeWorkType({ id: 'shoot' })];
  const field = { id: 'cut', name: 'Client', types: null };
  const asked = [
    askedFor({ action: 'work.add', list: 'statuses', id: 'nowhere', seen: null }),
    askedFor({ action: 'work.add', list: 'types', id: 'nowhere', seen: null }),
    askedFor({ action: 'work.edit', list: 'statuses', id: 'cut' }),
    askedFor({ action: 'work.edit', list: 'statuses', id: 'cut', seen: type }),
    askedFor({ action: 'work.edit', list: 'statuses', id: 'cut', seen: field }),
    askedFor({ action: 'work.edit', list: 'types', id: 'shoot', seen: null }),
    askedFor({ action: 'work.edit', list: 'types', id: 'shoot', seen: status }),
    askedFor({ action: 'work.remove', list: 'statuses', id: 'cut' }),
    askedFor({ action: 'work.remove', list: 'types', id: 'shoot' }),
    askedFor({ action: 'work.remove', list: 'statuses', id: 'cut', was: type }),
    askedFor({ action: 'work.remove', list: 'statuses', id: 'cut', seen: status }),
    askedFor({ action: 'work.remove', list: 'statuses', id: 'cut', was: makePriority() }),
    askedFor({ action: 'work.remove', list: 'statuses', id: 'cut', seen: ['LUM-1'] }),
  ];
  assert.deepEqual(
    asked,
    Array.from({ length: 13 }, () => null),
  );
});

void test('a field, a set or a kind of links of the workspace’s own, which the server does not keep, is refused as coming later', () => {
  const was = { id: 'cut', name: 'Client', types: null };
  assert.throws(
    () => askedFor({ action: 'work.remove', list: 'fields', id: 'cut', was }),
    new ComingLaterError('Vikha does not keep fields of a workspace’s own yet'),
  );
  assert.throws(
    () => askedFor({ action: 'set.add', list: 'sets', id: 'cut', seen: null }),
    new ComingLaterError('Vikha does not keep sets of types and statuses yet'),
  );
  assert.throws(
    () => askedFor({ action: 'linkKind.add', list: 'links', id: 'cut', seen: null }),
    new ComingLaterError('Vikha does not keep kinds of links of a workspace’s own yet'),
  );
});
