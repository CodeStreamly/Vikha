// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The names a project may newly have for one who sees some projects and for one who sees every: a name reads as an id
 * by its Latin letters and digits, and records are kept under ids.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { ProjectChanging } from '../../src/domain/changingProjects.ts';
import { makeKnown, makeLumen, makeProjectStep, refusal } from '../projects.ts';

/** One who sees the website alone. */
const WEBSITE = { projects: ['acmewebsite'] } as const;

/** Another name than «Lumen Works», read as its id. */
const LIKE_LUMEN = 'Lumen Works \u00e9';

/** The website alone seen, with records kept under its own id and under `oldgarden`, which no project has. */
function makeRecordsKept(): Pick<ProjectChanging, 'projects' | 'keptUnder'> {
  return { ...WEBSITE, keptUnder: new Set(['acmewebsite', 'oldgarden']) };
}

test('one who sees some projects gives theirs no name that reads as the id of another', () => {
  const words = `«${LIKE_LUMEN}» would share its address with another project`;
  assert.deepEqual(
    [refusal({ name: LIKE_LUMEN }, WEBSITE), refusal({ formerNames: [LIKE_LUMEN] }, WEBSITE)],
    [
      ['name', words],
      ['formerNames', words],
    ],
  );
});

test('nor one that reads as an id a former name of another gives, though it is an id of the project itself', () => {
  const twin = makeLumen({ formerNames: [{ name: 'Acme Website', until: null }] });
  const held = makeKnown({ name: 'Acme Shop' });
  assert.deepEqual(
    [
      refusal({ name: 'Lumen \u00e9' }, WEBSITE),
      refusal({ name: 'Acme Website \u00e9' }, { ...WEBSITE, held, others: [twin] }),
    ],
    [
      ['name', '«Lumen \u00e9» would share its address with another project'],
      ['name', '«Acme Website \u00e9» would share its address with another project'],
    ],
  );
});

test('the refusal names the project that holds the id to one who sees it', () => {
  const projects = ['acmewebsite', 'lumenworks'];
  assert.deepEqual(
    [refusal({ name: LIKE_LUMEN }, { projects }), refusal({ formerNames: ['Lumen \u00e9'] }, { projects })],
    [
      ['name', `«${LIKE_LUMEN}» would share its address with «Lumen Works»`],
      ['formerNames', '«Lumen \u00e9» would share its address with «Lumen Works»'],
    ],
  );
});

test('a name another project has keeps the words of a name taken, whatever is kept under its id', () => {
  const keptUnder = new Set(['lumenworks']);
  assert.deepEqual(refusal({ name: 'LUMEN WORKS' }, { ...WEBSITE, keptUnder }), [
    'name',
    '«LUMEN WORKS» is taken by another project',
  ]);
});

test('one who sees some projects gives theirs no name that records are kept under, on the way back neither', () => {
  const before = { name: 'Old Garden', code: null, formerNames: [] };
  const held = makeKnown({ log: [makeProjectStep({ before })] });
  const words = '«Old Garden» would share its address with another project';
  assert.deepEqual(
    [
      refusal({ name: 'Old Garden' }, makeRecordsKept()),
      refusal({ formerNames: ['Old Garden'] }, makeRecordsKept()),
      refusal({ step: 0 }, { ...makeRecordsKept(), held }),
    ],
    [
      ['name', words],
      ['formerNames', words],
      ['name', words],
    ],
  );
});

test('a name that reads as an id the project already has, by itself or by a former name, is taken', () => {
  const held = makeKnown({ formerNames: [{ name: 'Old Garden', until: null }] });
  assert.deepEqual(
    [
      refusal({ name: 'Acme Website \u00e9' }, makeRecordsKept()),
      refusal({ formerNames: ['Old Garden', 'Old Garden \u00e9'] }, { ...makeRecordsKept(), held }),
    ],
    [
      [null, 'kept'],
      [null, 'kept'],
    ],
  );
});

test('a name no record is kept under, one of no Latin letter and a code are taken by one who sees some projects', () => {
  const nameless = makeLumen({ id: 'none', name: 'Αυλή' });
  const kept = { ...WEBSITE, keptUnder: new Set(['none', 'oldgarden']), others: [nameless] };
  assert.deepEqual(
    [refusal({ name: 'Garden' }, kept), refusal({ name: 'Κήπος' }, kept), refusal({ code: 'oldgarden' }, kept)],
    [
      [null, 'kept'],
      [null, 'kept'],
      [null, 'kept'],
    ],
  );
});

test('one who sees every project gives theirs each of those names', () => {
  const every = { ...makeRecordsKept(), projects: 'all' } as const;
  const asked = [{ name: LIKE_LUMEN }, { formerNames: [LIKE_LUMEN] }, { name: 'Lumen \u00e9' }, { name: 'Old Garden' }];
  assert.deepEqual(
    asked.map((one) => refusal(one, every)),
    [
      [null, 'kept'],
      [null, 'kept'],
      [null, 'kept'],
      [null, 'kept'],
    ],
  );
});
