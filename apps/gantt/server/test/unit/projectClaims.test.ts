// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The names a project may newly have for one who sees some projects and for one who sees every: a name reads as an id
 * by its Latin letters and digits, and records are kept under ids.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { ProjectChanging } from '../../src/domain/changingProjects.ts';
import type { KnownProject } from '../../src/domain/projects.ts';
import { makeKnown, makeLumen, makeProjectStep, refusal } from '../projects.ts';
import { OWNERS_RIGHTS } from '../../src/domain/rights.ts';
import { rightsOn } from '../rights.ts';

/** One who sees the website alone. */
const WEBSITE = { rights: rightsOn(['acmewebsite']) } as const;

/** Another name than «Lumen Works», read as its id. */
const LIKE_LUMEN = 'Lumen Works \u00e9';

/** Another name than «Garden», read as the id it reads as. */
const LIKE_GARDEN = 'Garden \u00e9';

/** A project called «Garden» now, under an id its name does not read as. */
function makeGarden(name = 'Garden'): KnownProject {
  return makeKnown({ id: 'acmewebsite2', name, sources: [{ id: 't-2', name }] });
}

/** The website alone seen, with records kept under its own id and under `oldgarden`, which no project has. */
function makeRecordsKept(): Pick<ProjectChanging, 'rights' | 'keptUnder'> {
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

test('nor one that reads as the id the name of another now reads as, whatever id that one has', () => {
  const beside = { ...WEBSITE, others: [makeGarden()] };
  const both = { ...beside, rights: rightsOn(['acmewebsite', 'acmewebsite2']) };
  const refused = `«${LIKE_GARDEN}» would share its address with`;
  assert.deepEqual(
    [
      refusal({ name: LIKE_GARDEN }, beside),
      refusal({ formerNames: [LIKE_GARDEN] }, beside),
      refusal({ formerNames: [LIKE_GARDEN] }, both),
      refusal({ formerNames: [LIKE_GARDEN] }, { others: [makeGarden()] }),
      refusal({ formerNames: ['Yard'] }, beside),
    ],
    [
      ['name', `${refused} another project`],
      ['formerNames', `${refused} another project`],
      ['formerNames', `${refused} «Garden»`],
      [null, 'kept'],
      [null, 'kept'],
    ],
  );
});

test('a name that reads as an id the project already has may be given, though the name of another reads as it', () => {
  const held = makeKnown({ formerNames: [{ name: 'Garden \u00f6', until: null }] });
  const website = { ...WEBSITE, others: [makeGarden('Acme Website \u00f6')] };
  assert.deepEqual(
    [
      refusal({ name: 'Acme Website \u00e9' }, website),
      refusal({ name: LIKE_GARDEN }, { ...WEBSITE, held, others: [makeGarden()] }),
    ],
    [
      [null, 'kept'],
      [null, 'kept'],
    ],
  );
});

test('the refusal names the project that holds the id to one who sees it', () => {
  const projects = ['acmewebsite', 'lumenworks'];
  assert.deepEqual(
    [
      refusal({ name: LIKE_LUMEN }, { rights: rightsOn(projects) }),
      refusal({ formerNames: ['Lumen \u00e9'] }, { rights: rightsOn(projects) }),
    ],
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

test('a name that reads as an id the project already has, by itself or by a former name, may be given', () => {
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

test('one who sees some projects may give a name no record is kept under, one of no Latin letter and any code', () => {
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
  const every = { ...makeRecordsKept(), rights: OWNERS_RIGHTS } as const;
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
