// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Making a project of one of the tracker's: what is kept of it, the line its history starts with, what it is refused
 * for, and that it is on the plan before its first task, takes the tracker's tasks and keeps the name typed for it.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { pickedProject, TrackerProjectTakenError, type PickAsked } from '../../src/domain/pickedProjects.ts';
import { buildPlan } from '../../src/domain/plan.ts';
import { recognized } from '../../src/domain/projects.ts';
import { makeAdding, makeFound, makeHarbor, makeKeptPick, makePickAsked } from '../ownProjects.ts';
import { makeChanging, makeKnown, makeLumen, originTasks, saveRefusal } from '../projects.ts';
import { makeRights } from '../rights.ts';
import { sources } from '../support.ts';

/** Any part of a pick. */
type Picking = Partial<Parameters<typeof pickedProject>[2]> & {
  readonly known?: Parameters<typeof pickedProject>[0];
  readonly found?: Partial<ReturnType<typeof makeFound>>;
};

/** The tracker's «Harbor» picked so beside the website and Lumen Works, the workspace reading none of its projects. */
function picked(over: Partial<PickAsked> = {}, picking: Picking = {}): ReturnType<typeof pickedProject> {
  const { known = [makeKnown(), makeLumen()], found = {}, ...more } = picking;
  const making = { ...makeChanging({ change: makeAdding() }), chosen: [], ...more };
  return pickedProject(known, { asked: makePickAsked(over), found: makeFound(found) }, making);
}

/** The words the pick is refused with, and whose the project is when it is taken. */
function taken(picking: Picking): readonly [string, string | null] | null {
  try {
    picked({}, picking);
  } catch (error: unknown) {
    if (error instanceof TrackerProjectTakenError) return [error.message, error.holder];
    throw error;
  }
  return null;
}

test('AC3: a project picked has the tracker’s name and key and its source, no days of its own, and the line that made it', () => {
  const summary = 'New project «Harbor»: code «HRB»; together with the tracker’s project HRB «Harbor»';
  const step = { ...makeAdding({ summary }), at: '2026-12-03T14:05' };
  const { project } = picked();
  assert.deepEqual(picked(), { project: makeKeptPick(), step });
  assert.equal(project.own, undefined);
});

test('AC3: a name and a code typed stay, trimmed and in capitals, and the line says both they and the tracker’s', () => {
  const { project, step } = picked({ name: ' Pier ', code: ' pr ', formerNames: ['Quay'] });
  assert.deepEqual([project.id, project.name, project.code], ['pier', 'Pier', 'PR']);
  assert.equal(
    step.summary,
    'New project «Pier»: code «PR»; together with the tracker’s project HRB «Harbor»; former names: «Quay»',
  );
});

test('a name of spaces alone is none typed: the project is called as the tracker calls it', () => {
  assert.equal(picked({ name: '  ' }).project.name, 'Harbor');
});

test('a tracker’s key is the code as far as a code goes, and none is given where it is another’s or no code', () => {
  const codes = ['HARBOR_LONG_KEY', 'LW', '-H'].map((key) => picked({}, { found: { key } }).project.code);
  assert.deepEqual(codes, ['HARBOR_LON', undefined, undefined]);
  const { summary } = picked({}, { found: { key: '-H' } }).step;
  assert.equal(summary, 'New project «Harbor»: together with the tracker’s project -H «Harbor»');
});

test('a name or a code typed that another project has is refused at its field', () => {
  assert.deepEqual(
    [{ name: 'lumen works' }, { code: 'lw' }, { formerNames: ['LW'] }].map((over) => saveRefusal(() => picked(over))),
    [
      ['name', '«lumen works» is taken by «Lumen Works»'],
      ['code', '«LW» is taken by «Lumen Works»'],
      ['formerNames', '«LW» is taken by «Lumen Works»'],
    ],
  );
});

test('AC3: a tracker’s project that is one of Vikha’s already is taken by it, whatever that one is called', () => {
  const held = makeKeptPick({ id: 'pier', name: 'Pier' });
  assert.deepEqual(taken({ known: [held] }), ['The tracker’s project HRB is taken already: by «Pier»', 'Pier']);
});

test('AC5: to one who does not see the project that has it, it is taken and no more is said', () => {
  const held = makeKeptPick({ id: 'pier', name: 'Pier' });
  const words = 'The tracker’s project HRB is taken already';
  assert.deepEqual(taken({ known: [held], rights: makeRights({ projects: ['acmewebsite'] }) }), [words, null]);
});

test('a tracker’s project the workspace reads already is taken, by name or with every one read', () => {
  const words = 'The tracker’s project HRB is taken already';
  assert.deepEqual(
    [taken({ chosen: ['AC', 'HRB'] }), taken({ chosen: 'all' }), taken({ chosen: ['AC'] })],
    [[words, null], [words, null], null],
  );
});

test('a tracker’s project whose keys start as those of tasks kept in Vikha is refused, that project named to who sees it', () => {
  const known = [makeHarbor({ name: 'Pier', id: 'pier', code: 'PR' })];
  const starts = [{ start: 'HRB', project: 'pier' }];
  const why = 'start with HRB, as those of the tracker’s project do: a key is of one task. Pick another project';
  assert.deepEqual(
    [
      saveRefusal(() => picked({}, { known, starts })),
      saveRefusal(() => picked({}, { known, starts, rights: makeRights({ projects: ['acmewebsite'] }) })),
      saveRefusal(() => picked({}, { known, starts: [{ start: 'HRB', project: null }] })),
      saveRefusal(() => picked({}, { known, starts: [{ start: 'PR', project: 'pier' }] })),
    ],
    [
      [null, `The keys of tasks of «Pier», kept in Vikha, ${why}`],
      [null, `The keys of tasks of another project, kept in Vikha, ${why}`],
      [null, `The keys of tasks of another project, kept in Vikha, ${why}`],
      [null, 'kept'],
    ],
  );
});

test('a tracker’s project whose key is that of a project in Vikha with no task yet is refused too', () => {
  const known = [makeHarbor({ name: 'Pier', id: 'pier', code: 'HRB' })];
  assert.equal(saveRefusal(() => picked({}, { known }))[1].startsWith('The keys of tasks of «Pier»'), true);
});

test('who makes it is a person of the plan, and it needs no reason', () => {
  assert.deepEqual(
    saveRefusal(() => picked({}, { change: makeAdding({ by: 'nobody' }) })),
    [null, 'who enters it is not a person of the plan'],
  );
});

test('AC3: a project picked is on the plan before its first task; one only read from tasks is not', () => {
  const { project, step } = picked();
  const known = [{ ...project, log: [step] }, makeKeptPick({ id: 'pier' })];
  assert.deepEqual(
    buildPlan(sources({ tasks: [], known })).projects.map(({ id }) => id),
    ['harbor'],
  );
});

test('AC3: the tracker’s tasks are the picked project’s, whose typed name stays while the tracker’s own does', () => {
  const { project } = picked({ name: 'Pier' }, { found: { source: 't-1', name: 'Acme — Website' }, known: [] });
  const tasks = originTasks('Acme — Website');
  const seen = [{ id: 't-1', name: 'Acme — Website', key: 'HRB', earlier: [] }];
  const known = recognized([project], seen, '2026-12-04');
  const plan = buildPlan(sources({ tasks, known }));
  assert.deepEqual(
    plan.projects.map(({ id, name }) => [id, name]),
    [['pier', 'Pier']],
  );
  assert.equal(
    plan.items.every((item) => item.project === 'pier'),
    true,
  );
});
