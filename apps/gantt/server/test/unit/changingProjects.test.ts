// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Changing what a project is called: what is kept, what the history says, and what is refused for which field.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { changedProject, type NamingAsked } from '../../src/domain/changingProjects.ts';
import type { KnownProject } from '../../src/domain/projects.ts';
import { makeChanging, makeKnown, makeLumen, makeProjectChange, makeProjectStep, refusal } from '../projects.ts';
import { rightsOn } from '../rights.ts';

/** The website after this change, beside Lumen Works unless others are given. */
function changed(
  asked: NamingAsked,
  held = makeKnown(),
  others: readonly KnownProject[] = [makeLumen()],
): KnownProject {
  return changedProject([held, others], asked, makeChanging()).project;
}

/** What the history says of this change. */
function told(asked: NamingAsked, held = makeKnown()): string {
  return changedProject([held, []], asked, makeChanging()).step.summary;
}

test('AC2: a renamed project keeps its id and its source, and its old name among those it had till today', () => {
  assert.deepEqual(changed({ name: ' Acme Shop ' }), {
    ...makeKnown({ name: 'Acme Shop', formerNames: [{ name: 'Acme — Website', until: '2026-12-03' }] }),
    log: [],
  });
});

test('AC2: the line of the history says who, when, why and what it was called before', () => {
  const held = makeKnown({ code: 'AW', formerNames: [{ name: 'Acme Old', until: null }] });
  const { step } = changedProject([held, []], { name: 'Acme Shop', code: 'shop' }, makeChanging());
  const summary =
    'Project changed: name «Acme — Website» → «Acme Shop»; code «AW» → «SHOP»; former names added: «Acme — Website»';
  const before = { name: 'Acme — Website', code: 'AW', formerNames: [{ name: 'Acme Old', until: null }] };
  assert.deepEqual(step, { ...makeProjectChange(), at: '2026-12-03T14:05', summary, before });
});

test('AC2: a code is kept in capitals, taken away by null or nothing typed, and left as it is when not sent', () => {
  const coded = makeKnown({ code: 'AW' });
  assert.deepEqual(
    [
      changed({ code: ' acme-1 ' }).code,
      changed({ code: null }, coded),
      changed({ code: '  ' }, coded),
      changed({ name: 'Acme Shop' }, coded).code,
    ],
    ['ACME-1', { ...makeKnown(), log: [] }, { ...makeKnown(), log: [] }, 'AW'],
  );
  assert.deepEqual(
    [told({ code: null }, coded), told({ code: 'aw' })],
    ['Project changed: code «AW» → none', 'Project changed: code none → «AW»'],
  );
});

test('AC2: a former name added by hand has no day, one held keeps its own, one left out goes', () => {
  const held = makeKnown({
    formerNames: [
      { name: 'Acme Old', until: '2026-10-01' },
      { name: 'Acme Portal', until: '2026-11-01' },
    ],
  });
  const asked = { formerNames: ['acme old', ' The site ', 'THE SITE', 'Acme  Website'] };
  assert.deepEqual(changed(asked, held).formerNames, [
    { name: 'Acme Old', until: '2026-10-01' },
    { name: 'The site', until: null },
  ]);
  assert.equal(
    told(asked, held),
    'Project changed: former names added: «The site»; former names removed: «Acme Portal»',
  );
});

test('AC2: several former names added at once are listed each, the one held with no day left out', () => {
  const held = makeKnown({ formerNames: [{ name: 'Acme Old', until: null }] });
  assert.equal(
    told({ formerNames: ['Acme Old', 'The site', 'Storefront'] }, held),
    'Project changed: former names added: «The site», «Storefront»',
  );
});

test('AC2: a rename keeps the old name with today’s day though the page sent it with none, or not at all', () => {
  const former = [{ name: 'Acme — Website', until: '2026-12-03' }];
  assert.deepEqual(
    [
      changed({ name: 'Acme Shop', formerNames: ['Acme — Website'] }).formerNames,
      changed({ name: 'Acme Shop', formerNames: [] }).formerNames,
      changed({ name: 'Lumen' }, makeLumen(), []).formerNames,
      changed({ name: 'ACME WEBSITE' }),
    ],
    [
      former,
      former,
      [{ name: 'Lumen Works', until: '2026-12-03' }],
      { ...makeKnown({ name: 'ACME WEBSITE' }), log: [] },
    ],
  );
});

test('AC2: a line of the history is gone back before, whole, as a new line', () => {
  const before = { name: 'Acme Old', code: null, formerNames: [{ name: 'Acme', until: '2026-01-01' }] };
  const line = { ...makeProjectChange(), at: '2026-12-01T10:00', before };
  const held = makeKnown({ code: 'AW', formerNames: [{ name: 'Acme Old', until: '2026-12-01' }], log: [line] });
  const { project, step } = changedProject([held, []], { step: 0 }, makeChanging());
  const formerNames = [...before.formerNames, { name: 'Acme — Website', until: '2026-12-03' }];
  assert.deepEqual(project, makeKnown({ name: before.name, formerNames, log: [line] }));
  assert.equal(
    step.summary,
    'Restored as before 2026-12-01 10:00: name «Acme — Website» → «Acme Old»; code «AW» → none; ' +
      'former names added: «Acme», «Acme — Website»; former names removed: «Acme Old»',
  );
});

test('AC2: a name put back keeps every name the project was called by since, and not one added since by hand', () => {
  const before = { name: 'Acme Draft', code: null, formerNames: [{ name: 'Acme', until: null }] };
  const formerNames = [
    { name: 'ACME', until: '2026-10-01' },
    { name: 'Acme Draft', until: '2026-11-01' },
    { name: 'Acme Portal', until: '2026-12-01' },
    { name: 'The site', until: null },
  ];
  assert.deepEqual(changed({ step: 0 }, makeKnown({ formerNames, log: [makeProjectStep({ before })] })).formerNames, [
    { name: 'Acme', until: null },
    { name: 'Acme Portal', until: '2026-12-01' },
    { name: 'Acme — Website', until: '2026-12-03' },
  ]);
});

test('AC2: a line that changed the code alone is put back with the name and its former ones as they stand', () => {
  const formerNames = [{ name: 'Acme Old', until: '2026-10-01' }];
  const before = { name: 'Acme — Website', code: 'AW', formerNames };
  const held = makeKnown({ formerNames, log: [makeProjectStep({ before })] });
  const { project, step } = changedProject([held, []], { step: 0 }, makeChanging());
  assert.deepEqual([project.code, project.formerNames], ['AW', formerNames]);
  assert.equal(step.summary, 'Restored as before 2026-12-03 14:05: code none → «AW»');
});

test('AC2: the day a former name stopped comes back when it alone differs', () => {
  const formerNames = [{ name: 'Acme Old', until: '2026-10-01' }];
  const before = { name: 'Acme — Website', code: null, formerNames };
  const log = [{ ...makeProjectChange(), at: '2026-12-01T10:00', before }];
  const held = makeKnown({ formerNames: [{ name: 'Acme Old', until: null }], log });
  assert.deepEqual(changed({ step: 0 }, held).formerNames, formerNames);
});

test('AC2: a line the history does not have, and a change of nothing, are refused', () => {
  const none = [null, 'The history has no such line: there is nothing to restore.'];
  const same = [null, 'Nothing to change: the project is already called so.'];
  assert.deepEqual(
    [refusal({ step: 0 }), refusal({}), refusal({ name: 'Acme — Website', code: null, formerNames: [] })],
    [none, same, same],
  );
});

test('AC2: a change with no reason, or by nobody of the plan, is refused, a restore too', () => {
  const [noReason, nobody] = [makeProjectChange('project.restore', { comment: ' ' }), makeProjectChange()];
  assert.deepEqual(
    [refusal({ step: 0 }, { change: noReason }), refusal({ code: 'A' }, { change: nobody, people: new Set() })],
    [
      [null, 'a comment is required (up to 2000 characters)'],
      [null, 'who enters it is not a person of the plan'],
    ],
  );
});

test('AC3: a name another project has or had, or its code, is refused for its field, naming it to one who sees it', () => {
  const taken = (said: string): string => `«${said}» is taken by «Lumen Works»`;
  assert.deepEqual(
    [
      refusal({ name: 'lumen works' }),
      refusal({ name: 'Lumen' }),
      refusal({ name: 'LW' }),
      refusal({ code: 'lumen' }),
      refusal({ code: 'lw' }),
      refusal({ formerNames: ['Lumen Works'] }),
    ],
    [
      ['name', taken('lumen works')],
      ['name', taken('Lumen')],
      ['name', taken('LW')],
      ['code', taken('LUMEN')],
      ['code', taken('LW')],
      ['formerNames', taken('Lumen Works')],
    ],
  );
});

test('AC3: one who does not see the project that holds the name is not told which it is', () => {
  const elsewhere = makeLumen({ id: 'lumen2', name: 'Lumen' });
  assert.deepEqual(
    [
      refusal({ name: 'Lumen' }, { rights: rightsOn(['acmewebsite']) }),
      refusal({ name: 'Lumen' }, { rights: rightsOn(['acmewebsite', 'lumen2']), others: [makeLumen(), elsewhere] }),
    ],
    [
      ['name', '«Lumen» is taken by another project'],
      ['name', '«Lumen» is taken by «Lumen»'],
    ],
  );
});

test('AC3: what the project already has or had is not asked about again, but its name is on a rename back', () => {
  const twin = makeLumen({ name: 'Acme — Website', code: 'OTHER', formerNames: [{ name: 'Acme Old', until: null }] });
  const held = makeKnown({ code: 'AW', formerNames: [{ name: 'Acme Old', until: null }] });
  assert.deepEqual(
    [
      changed({ code: 'NEW', formerNames: ['Acme Old', 'Acme — Website'] }, held, [twin]).code,
      refusal({ name: 'Acme Old' }, { held, others: [twin] }),
    ],
    ['NEW', ['name', '«Acme Old» is taken by «Acme — Website»']],
  );
});

test('AC3: a code the project already has does not stop its rename, though another project is now called so', () => {
  const twin = makeLumen({ name: 'AW' });
  const held = makeKnown({ code: 'AW' });
  assert.equal(changed({ name: 'Acme Shop' }, held, [twin]).name, 'Acme Shop');
});

test('AC3: a name taken since by another project is refused on the way back too', () => {
  const before = { name: 'Lumen', code: null, formerNames: [] };
  const held = makeKnown({ log: [{ ...makeProjectChange(), at: '2026-12-01T10:00', before }] });
  assert.deepEqual(refusal({ step: 0 }, { held }), ['name', '«Lumen» is taken by «Lumen Works»']);
});

test('a name takes 1 to 200 characters, a code 1 to 10 letters and digits of any script', () => {
  const [name, code] = [
    'a name takes 1 to 200 characters',
    'the code takes 1 to 10 letters and digits, with no spaces',
  ];
  assert.deepEqual(
    [
      refusal({ name: ' ' }),
      refusal({ name: 'n'.repeat(201) }),
      refusal({ name: 'n'.repeat(200) }),
      refusal({ name: `Acme Website${'!'.repeat(200)}` }),
      refusal({ formerNames: [''] }),
      refusal({ code: 'A'.repeat(11) }),
      refusal({ code: 'A B' }),
      refusal({ code: '-A' }),
      refusal({ code: 'Κήπος_2-AB' }),
    ],
    [
      ['name', name],
      ['name', name],
      [null, 'kept'],
      ['name', name],
      ['formerNames', name],
      ['code', code],
      ['code', code],
      ['code', code],
      [null, 'kept'],
    ],
  );
});

test('a project takes up to 100 former names; one that has more already is still changed', () => {
  const names = (count: number): string[] => Array.from({ length: count }, (_, at) => `Old ${String(at)}`);
  const full = makeKnown({ formerNames: names(101).map((name) => ({ name, until: null })) });
  assert.deepEqual(
    [
      refusal({ formerNames: names(100) }),
      refusal({ formerNames: names(101) }),
      refusal({ code: 'AW' }, { held: full }),
    ],
    [
      [null, 'kept'],
      ['formerNames', 'a project takes up to 100 former names'],
      [null, 'kept'],
    ],
  );
});
