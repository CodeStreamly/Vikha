// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The factories of `test/projects.ts`: their defaults written out, an override that changes only its field, and a
 * store that keeps what it is told.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import {
  makeAdding,
  makeAsked,
  makeFound,
  makeHarbor,
  makeKeptPick,
  makeMade,
  makeMaker,
  makePickAsked,
  tasksBeside,
} from '../ownProjects.ts';
import {
  keptUnderId,
  makeChanging,
  makeKnown,
  makeLumen,
  makeProjectChange,
  makeProjectStep,
  makeSeen,
  MemoryProjects,
  originTasks,
  refusal,
  renamingCopy,
  tasksBesideLumen,
} from '../projects.ts';

test('a known project and a seen one are the website by its source, fresh on every call', () => {
  const website = 'Acme — Website';
  assert.deepEqual(
    [makeKnown(), makeKnown({ id: 'site' }).id, makeSeen(), makeSeen({ name: 'Site' }).name],
    [
      { id: 'acmewebsite', name: website, sources: [{ id: 't-1', name: website }], formerNames: [] },
      'site',
      { id: 't-1', name: website, earlier: [] },
      'Site',
    ],
  );
  assert.notEqual(makeKnown(), makeKnown());
});

test('Lumen Works has a code and a former name, and a change is the PM’s with a reason', () => {
  assert.deepEqual(
    [makeLumen(), makeLumen({ code: 'L' }).code, makeProjectChange(), makeProjectChange('project.restore').action],
    [
      {
        ...{ id: 'lumenworks', name: 'Lumen Works', code: 'LW', sources: [{ id: 't-2', name: 'Lumen Works' }] },
        formerNames: [{ name: 'Lumen', until: '2026-11-01' }],
      },
      'L',
      { action: 'project.edit', by: 'pm-1', comment: 'the client asked', summary: 'told by the page' },
      'project.restore',
    ],
  );
});

test('a line of a history is that change, with the draft’s name before it', () => {
  const before = { name: 'Acme Draft', code: null, formerNames: [] };
  assert.deepEqual(makeProjectStep(), { ...makeProjectChange(), at: '2026-12-03T14:05', before });
  assert.equal(makeProjectStep({ by: 'dev-1' }).by, 'dev-1');
});

test('a change is one of who sees every project, no record kept, and is refused for its field or taken', () => {
  assert.deepEqual(makeChanging(), {
    ...{ change: makeProjectChange(), people: new Set(['pm-1']), projects: 'all', keptUnder: new Set() },
    ...{ starts: [], today: '2026-12-03', at: '2026-12-03T14:05' },
  });
  assert.deepEqual(makeChanging({ projects: [] }).projects, []);
  assert.deepEqual(
    [refusal({ code: '-' })[0], refusal({}), refusal({ code: 'AW' })],
    ['code', [null, 'Nothing to change: the project is already called so.'], [null, 'kept']],
  );
});

test('a task of Lumen Works comes with no source beside the website’s; a payment is kept under the id given', async () => {
  const copy = await renamingCopy();
  await keptUnderId(copy, 'PL-5', 'lumenworks', { label: 'Lumen' });
  const held = await copy.payments.get('PL-5');
  assert.deepEqual(
    [
      tasksBesideLumen().flatMap(({ project, origin }) => (project === 'Lumen Works' ? [origin ?? null] : [])),
      [held?.project, held?.label, held?.title],
    ],
    [[null], ['lumenworks', 'Lumen', 'Old one']],
  );
});

test('a task of no project gets no source; the others are named and read as given', () => {
  assert.deepEqual(
    originTasks('Lumen Works', 'Lumen').map(({ project, origin }) => [project, origin?.readAs]),
    [
      ['Lumen Works', 'Lumen'],
      ['Lumen Works', 'Lumen'],
      ['Lumen Works', 'Lumen'],
      [null, undefined],
      ['Lumen Works', 'Lumen'],
      [null, undefined],
    ],
  );
});

test('«Harbor» is a project made in Vikha, asked for with no code or reason by one who sees every project', () => {
  const own = { start: '2026-12-07', deadline: '2027-02-26' };
  assert.deepEqual(makeHarbor(), { id: 'harbor', name: 'Harbor', sources: [], formerNames: [], own });
  assert.deepEqual(makeAsked(), { name: 'Harbor', code: null, formerNames: [], ...own });
  assert.deepEqual([makeAdding().action, makeAdding().comment], ['project.add', '']);
  assert.deepEqual([makeMade().comment, makeMade('asked').comment, makeMade().at], ['', 'asked', '2026-12-03T14:05']);
  assert.deepEqual([makeMaker().access.projects, makeMaker([]).access.projects], ['all', []]);
});

test('the tracker’s «Harbor» is found by its key, asked for with nothing typed and kept with its source', () => {
  assert.deepEqual(makeFound(), { key: 'HRB', name: 'Harbor', source: 't-9' });
  assert.deepEqual(makePickAsked(), { name: '', code: null, formerNames: [] });
  const sources = [{ id: 't-9', name: 'Harbor', key: 'HRB' }];
  assert.deepEqual(makeKeptPick(), { id: 'harbor', name: 'Harbor', code: 'HRB', sources, formerNames: [] });
});

test('the tracker’s own project beside the website comes with its id only when given one', () => {
  const origins = [tasksBeside('Pier'), tasksBeside('Pier', 't-9')].map((tasks) =>
    tasks.flatMap(({ project, origin }) => (project === 'Pier' ? [origin ?? null] : [])),
  );
  assert.deepEqual(origins, [[null], [{ id: 't-9', readAs: 'Pier' }]]);
});

test('the store in memory keeps what is learned and counts it; the copy starts with it empty', async () => {
  const store = new MemoryProjects();
  await store.keep(() => [makeKnown()]);
  const copy = await renamingCopy();
  assert.deepEqual([await store.all(), store.writes, copy.projects.known], [[makeKnown()], 1, []]);
});
