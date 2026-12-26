// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Making a project in Vikha itself: what is kept of it, the line its history starts with, and what it is refused for.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { ProjectChanging } from '../../src/domain/changingProjects.ts';
import { madeProject, type ProjectAsked } from '../../src/domain/makingProjects.ts';
import { makeAdding, makeAsked, makeHarbor } from '../ownProjects.ts';
import { makeChanging, makeKnown, makeLumen, saveRefusal } from '../projects.ts';

/** The project made so beside the website and Lumen Works. */
function made(over: Partial<ProjectAsked> = {}, making: Partial<ProjectChanging> = {}): ReturnType<typeof madeProject> {
  return madeProject([makeKnown(), makeLumen()], makeAsked(over), makeChanging({ change: makeAdding(), ...making }));
}

/** The field and the words the project is refused with; «kept» when it is taken. */
function refusal(over: Partial<ProjectAsked>, making: Partial<ProjectChanging> = {}): readonly [string | null, string] {
  return saveRefusal(() => made(over, making));
}

test('AC1: a project is kept as asked, with the line that made it, which asks no reason and has nothing before it', () => {
  const summary = 'New project «Harbor»: start 2026-12-07; deadline 2027-02-26';
  assert.deepEqual(made(), {
    project: makeHarbor(),
    step: { ...makeAdding({ summary }), at: '2026-12-03T14:05' },
  });
});

test('AC1: its code is kept in capitals, its names trimmed and once each, a deadline is not needed, and the line says it all', () => {
  const formerNames = [' Harbour ', 'HARBOUR', 'Pier', 'harbor'];
  const { project, step } = made({ name: ' Harbor ', code: ' hb ', formerNames, deadline: null });
  const former = [
    { name: 'Harbour', until: null },
    { name: 'Pier', until: null },
  ];
  assert.deepEqual(
    project,
    makeHarbor({ code: 'HB', formerNames: former, own: { start: '2026-12-07', deadline: null } }),
  );
  assert.equal(step.summary, 'New project «Harbor»: code «HB»; start 2026-12-07; former names: «Harbour», «Pier»');
});

test('its id is one no project has or had, and nothing is kept under', () => {
  const ids = [new Set<string>(), new Set(['harbor']), new Set(['harbor', 'harbor2'])];
  assert.deepEqual(
    ids.map((keptUnder) => made({}, { keptUnder }).project.id),
    ['harbor', 'harbor2', 'harbor3'],
  );
});

test('AC5: a name or a code another project has or had is refused at its field, as in a rename', () => {
  assert.deepEqual(
    [
      refusal({ name: 'Lumen Works' }),
      refusal({ name: 'lumen' }),
      refusal({ code: 'lw' }),
      refusal({ formerNames: ['LW'] }),
    ],
    [
      ['name', '«Lumen Works» is taken by «Lumen Works»'],
      ['name', '«lumen» is taken by «Lumen Works»'],
      ['code', '«LW» is taken by «Lumen Works»'],
      ['formerNames', '«LW» is taken by «Lumen Works»'],
    ],
  );
});

test('a project with no name, a code of signs, a deadline before the start or a blank former name is refused at its field', () => {
  assert.deepEqual(
    [
      refusal({ name: '  ' }),
      refusal({ code: '!' }),
      refusal({ deadline: '2026-12-06' }),
      refusal({ formerNames: [' '] }),
    ],
    [
      ['name', 'a name takes 1 to 200 characters'],
      ['code', 'the code takes 1 to 10 letters and digits, with no spaces'],
      ['deadline', 'the deadline cannot be before the start'],
      ['formerNames', 'a name takes 1 to 200 characters'],
    ],
  );
  assert.deepEqual(refusal({ code: ' ', deadline: '2026-12-07' }), [null, 'kept']);
});

test('a project is made with up to 100 former names, by a person of the plan', () => {
  const names = (count: number): string[] => Array.from({ length: count }, (_, at) => `Pier ${String(at)}`);
  assert.deepEqual(
    [
      refusal({ formerNames: names(100) }),
      refusal({ formerNames: names(101) }),
      refusal({}, { change: makeAdding({ by: 'nobody' }) }),
    ],
    [
      [null, 'kept'],
      ['formerNames', 'a project takes up to 100 former names'],
      [null, 'who enters it is not a person of the plan'],
    ],
  );
});

test('one who sees only some projects gives the new one no name that reads as an id of another, or that records are kept under', () => {
  const some = { projects: ['acmewebsite'], keptUnder: new Set(['harbor']) };
  assert.deepEqual(
    [
      refusal({}, some),
      refusal({ name: 'Lumen \u00e9' }, some),
      refusal({ name: 'Lumen Works' }, some),
      refusal({ name: 'Pier' }, some),
    ],
    [
      ['name', '«Harbor» would share its address with another project'],
      ['name', '«Lumen \u00e9» would share its address with another project'],
      ['name', '«Lumen Works» is taken by another project'],
      [null, 'kept'],
    ],
  );
});

test('a former name that reads as an id of another project is refused to anyone: the other would lose its id to it', () => {
  assert.deepEqual(
    [refusal({ formerNames: ['Lumen Works \u00e9'] }), refusal({ name: 'Lumen Works \u00e9' })],
    [
      ['formerNames', '«Lumen Works \u00e9» would share its address with «Lumen Works»'],
      [null, 'kept'],
    ],
  );
});
