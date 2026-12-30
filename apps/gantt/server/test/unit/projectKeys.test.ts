// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The key of a project kept in Vikha: made of its name when none is chosen, refused where other tasks are called so,
 * kept once it is there, and none for a project of a tracker (#816).
 */
import assert from 'node:assert/strict';
import type { ProjectsSeen } from '@vikha/domain';
import { test } from 'vitest';
import { changedProject, remembered, type ProjectChanging } from '../../src/domain/changingProjects.ts';
import { madeProject, type ProjectAsked } from '../../src/domain/makingProjects.ts';
import { NameTakenError } from '../../src/domain/namingRefusals.ts';
import { without } from '../../src/domain/recording.ts';
import { projectKey, startsBeside, startsHeld } from '../../src/domain/projectKeys.ts';
import type { KnownProject } from '../../src/domain/projects.ts';
import { makeAdding, makeAsked, makeHarbor } from '../ownProjects.ts';
import { makeChanging, makeKnown, makeLumen, makeProjectStep, refusal, saveRefusal } from '../projects.ts';
import { rightsOn } from '../rights.ts';

/** What a key that is none is refused with. */
const SHAPE = ['code', 'the key takes 2 to 10 Latin letters and digits, a letter first'];

/** The code of the project made so beside these, at the address `lumen-works`. */
function codeOf(over: Partial<ProjectAsked>, making: Partial<ProjectChanging> = {}, known = [makeLumen()]): unknown {
  const changing = { ...makeChanging({ change: makeAdding(), ...making }), address: 'lumen-works' };
  return madeProject(known, makeAsked(over), changing).project.code;
}

/** What making a project so is refused with. */
const madeRefusal = (
  over: Partial<ProjectAsked>,
  making: Partial<ProjectChanging> = {},
): readonly [string | null, string] => saveRefusal(() => codeOf(over, making));

/** «Harbor» numbered by `HB`. */
const makeKeyed = (over: Partial<KnownProject> = {}): KnownProject => makeHarbor({ code: 'HB', ...over });

test('AC1: a key not chosen, or left empty, is made of the name, and of the address where the name has none', () => {
  assert.deepEqual(
    [codeOf({}), codeOf({ code: ' ' }), codeOf({ name: 'Harbor site' }), codeOf({ name: '2026' })],
    ['HARB', 'HARB', 'HS', 'LUME'],
  );
});

test('AC1: a key made of the name is the next one free, by more of its letters and then by others', () => {
  const taken = (...codes: string[]): KnownProject[] =>
    codes.map((code) => makeKnown({ id: code, name: `Site ${code}`, code }));
  assert.deepEqual(
    [
      codeOf({}, {}, taken('HARB')),
      codeOf({ name: 'Harbor site' }, {}, taken('HS')),
      codeOf({ name: 'Pier' }, { starts: [{ start: 'PIER', project: null }] }),
      codeOf({}, { starts: [{ start: 'HARB', project: 'pier' }] }),
    ],
    ['HARBO', 'HARB', 'PIERA', 'HARBO'],
  );
});

test('AC1: a key takes 2 to 10 Latin letters and digits, a letter first', () => {
  const wrong = ['H', '2B', 'H-B', 'H'.repeat(11), 'É1'].map((code) => madeRefusal({ code }));
  assert.deepEqual(wrong, Array(5).fill(SHAPE));
  assert.deepEqual([codeOf({ code: 'h2' }), codeOf({ code: 'H'.repeat(10) })], ['H2', 'H'.repeat(10)]);
});

/** «Lumen Works» of a tracker and «Pier» kept in Vikha, beside «Harbor». */
const OTHERS = [makeLumen(), makeKeyed({ id: 'pier', name: 'Pier', code: 'PR' })];

/** A start a task of «Pier» had, one of «Lumen Works», and one of a tracker's project nobody keeps here. */
const STARTS = [
  { start: 'OLD', project: 'pier' },
  { start: 'LX', project: 'lumenworks' },
  { start: 'JIRA', project: null },
];

/** The refusal of «Harbor» called by this key. */
function takenKey(code: string): unknown {
  try {
    return changedProject([makeKeyed(), OTHERS], { code }, makeChanging({ starts: STARTS }));
  } catch (error: unknown) {
    return error instanceof NameTakenError ? [error.field, error.kind, error.holder] : error;
  }
}

test('AC2: the refusal says which project has the key, and whether only its tasks before had it', () => {
  assert.deepEqual(['OLD', 'LX'].map(takenKey), [
    ['code', 'name-taken', { name: 'Pier', isFormer: true }],
    ['code', 'name-taken', { name: 'Lumen Works', isFormer: false }],
  ]);
});

test('AC2: a key another project’s tasks have or had is refused, that project told only to one who sees it', () => {
  const held = makeKeyed();
  const refused = (code: string, projects: ProjectsSeen = 'all'): unknown =>
    refusal({ code }, { held, others: OTHERS, starts: STARTS, rights: rightsOn(projects) });
  assert.deepEqual(
    [refused('OLD'), refused('OLD', ['harbor']), refused('JIRA'), refused('HX')],
    [
      ['code', '«OLD» is taken by «Pier»'],
      ['code', '«OLD» is taken by another project'],
      ['code', '«JIRA» is taken by another project'],
      [null, 'kept'],
    ],
  );
});

test('AC2: a name is no key: a project may be called as the tasks of another are', () => {
  const beside = { held: makeKeyed(), others: OTHERS, starts: STARTS };
  assert.deepEqual(refusal({ name: 'OLD' }, beside), [null, 'kept']);
});

test('AC2: a project takes back a key its own tasks had', () => {
  const starts = [{ start: 'OLD', project: 'harbor' }];
  assert.deepEqual(refusal({ code: 'OLD' }, { held: makeKeyed(), starts }), [null, 'kept']);
});

test('AC3: a key is changed, never taken away; a code that is no key may be', () => {
  assert.deepEqual(
    [
      refusal({ code: null }, { held: makeKeyed() }),
      refusal({ code: '' }, { held: makeKeyed() }),
      refusal({ code: null }, { held: makeKeyed({ code: 'H-B' }) }),
    ],
    [SHAPE, SHAPE, [null, 'kept']],
  );
});

test('AC3: going back before a project had a key puts back the rest and keeps the key', () => {
  const restored = (code: string | null): unknown => {
    const before = { name: 'Quay', code, formerNames: [] };
    const held = makeKeyed({ log: [makeProjectStep({ before })] });
    const { project } = changedProject([held, []], { step: 0 }, makeChanging());
    return [project.name, project.code];
  };
  assert.deepEqual([null, 'H-B', 'QY'].map(restored), [
    ['Quay', 'HB'],
    ['Quay', 'HB'],
    ['Quay', 'QY'],
  ]);
  const before = { name: 'Quay', code: null, formerNames: [] };
  const bare = makeHarbor({ log: [makeProjectStep({ before })] });
  assert.equal(changedProject([bare, []], { step: 0 }, makeChanging()).project.code, undefined);
});

test('AC6: a project from before with a code that is no key keeps it while something else of it changes', () => {
  const odd = makeKeyed({ code: 'H-B' });
  const { project } = changedProject([odd, []], { name: 'Quay' }, makeChanging());
  assert.deepEqual([project.code, projectKey(odd), projectKey(makeHarbor())], ['H-B', null, null]);
  assert.deepEqual([projectKey(makeKeyed()), projectKey(makeLumen())], ['HB', null]);
});

test('a name remembered for a payment asks nothing of the key the project has', () => {
  const by = { by: 'pm-1', ...without(makeChanging(), ['change', 'starts']) };
  assert.equal(remembered([makeKeyed(), []], 'Quay', by)?.project.code, 'HB');
});

test('a project of a tracker takes a code tasks are called by, since it numbers none', () => {
  assert.deepEqual(refusal({ code: 'OLD' }, { starts: [{ start: 'OLD', project: 'harbor' }] }), [null, 'kept']);
});

test('the starts held are those of every key a task has or had, once each, beside those of a tracker', () => {
  const tasks = [
    { key: 'HB-1', formerKeys: ['ACME-1', 'ACME-9'], project: 'harbor' },
    { key: 'HB-2', project: 'harbor' },
    { key: 'HB-3', project: null },
  ];
  const held = [
    { start: 'HB', project: 'harbor' },
    { start: 'ACME', project: 'harbor' },
    { start: 'HB', project: null },
  ];
  assert.deepEqual(startsHeld(tasks), held);
  assert.deepEqual(startsBeside(new Set(['LW']), tasks), [...held, { start: 'LW', project: null }]);
});
