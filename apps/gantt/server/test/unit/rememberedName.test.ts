// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The name remembered on a project: when it joins the former names, when there is nothing to add, and what is refused.
 */
import assert from 'node:assert/strict';
import type { ProjectsSeen } from '@vikha/domain';
import { test } from 'vitest';
import { pickedOut, remembered, type Remembering } from '../../src/domain/changingProjects.ts';
import { FieldRefusedError, RefusedError } from '../../src/domain/recording.ts';
import { makeKnown, makeLumen } from '../projects.ts';
import { OWNERS_RIGHTS } from '../../src/domain/rights.ts';
import { rightsOn } from '../rights.ts';

/** Remembering by pm-1 on 3 Dec 2026, who sees every project, no record kept, unless told otherwise. */
function makeRemembering(over: Partial<Remembering> = {}): Remembering {
  const now = { today: '2026-12-03', at: '2026-12-03T14:05' };
  return { by: 'pm-1', people: new Set(['pm-1']), rights: OWNERS_RIGHTS, keptUnder: new Set(), ...now, ...over };
}

test('AC6: a name to remember that a project not seen has is refused without naming that project', () => {
  const refused = (projects: ProjectsSeen): void => {
    remembered([makeKnown(), [makeLumen()]], 'Lumen', makeRemembering({ rights: rightsOn(projects) }));
  };
  assert.throws(
    () => {
      refused(['acmewebsite']);
    },
    new FieldRefusedError('formerNames', '«Lumen» is taken by another project'),
  );
  assert.throws(
    () => {
      refused('all');
    },
    new FieldRefusedError('formerNames', '«Lumen» is taken by «Lumen Works»'),
  );
});

test('AC6: a name to remember joins the former names; one that is the project’s name, code or former name changes nothing', () => {
  const held = makeKnown({ code: 'AW', formerNames: [{ name: 'Acme Old', until: '2026-10-01' }] });
  const names = (name: string): unknown => remembered([held, []], name, makeRemembering())?.project.formerNames;
  assert.deepEqual(
    [names('Storefront'), names('acme website'), names('aw'), names('ACME OLD')],
    [
      [
        { name: 'Acme Old', until: '2026-10-01' },
        { name: 'Storefront', until: null },
      ],
      undefined,
      undefined,
      undefined,
    ],
  );
});

test('AC6: a payment filed under no name has nothing to remember, which is said', () => {
  assert.throws(() => remembered([makeKnown(), []], ' ', makeRemembering()), RefusedError);
});

test('a project is picked out from the others by its id; one that is not there is refused', () => {
  assert.deepEqual(pickedOut([makeLumen(), makeKnown()], 'acmewebsite'), [makeKnown(), [makeLumen()]]);
  assert.throws(() => pickedOut([makeLumen()], 'acmewebsite'), new RefusedError('the plan has no such project'));
});
