// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The start and the deadline of a project made in Vikha itself: changed with a reason, told in its history and put back
 * from it; a project of the task source has none.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { changedProject, type ChangedProject, type NamingAsked } from '../../src/domain/changingProjects.ts';
import { makeHarbor, makeMade } from '../ownProjects.ts';
import { makeChanging, makeKnown, makeProjectChange, makeProjectStep, refusal } from '../projects.ts';

/** «Harbor» changed so. */
function changed(asked: NamingAsked, held = makeHarbor({ log: [makeMade()] })): ChangedProject {
  return changedProject([held, [makeKnown()]], asked, makeChanging());
}

test('AC4: the start and the deadline are changed with a reason, and the line says from what to what', () => {
  const { project, step } = changed({ start: '2026-12-14', deadline: null });
  assert.deepEqual(project.own, { start: '2026-12-14', deadline: null });
  assert.equal(step.summary, 'Project changed: start 2026-12-07 → 2026-12-14; deadline 2027-02-26 → none');
  assert.deepEqual(step.before, {
    ...{ name: 'Harbor', code: null, formerNames: [] },
    ...{ start: '2026-12-07', deadline: '2027-02-26' },
  });
  assert.deepEqual(
    refusal(
      { start: '2026-12-14' },
      { held: makeHarbor(), change: makeProjectChange('project.edit', { comment: '' }) },
    ),
    [null, 'a comment is required (up to 2000 characters)'],
  );
});

test('AC4: a change of one day, or of the name alone, leaves the others as they are', () => {
  const one = changed({ deadline: '2027-03-05' });
  assert.deepEqual(
    [one.project.own, one.step.summary],
    [{ start: '2026-12-07', deadline: '2027-03-05' }, 'Project changed: deadline 2027-02-26 → 2027-03-05'],
  );
  assert.deepEqual(changed({ name: 'Pier' }).project.own, makeHarbor().own);
});

test('AC4: a step put back brings the days before it, and one from before a line with none leaves them', () => {
  const naming = { name: 'Harbor', code: null, formerNames: [] };
  const dated = makeProjectStep({ before: { ...naming, ...{ start: '2026-12-01', deadline: null } } });
  const undated = makeProjectStep();
  const held = makeHarbor({ log: [makeMade(), dated, undated] });
  assert.deepEqual(
    [changed({ step: 1 }, held).project.own, changed({ step: 2 }, held).project.own],
    [{ start: '2026-12-01', deadline: null }, makeHarbor().own],
  );
});

test('there is nothing to go back to before the line that made the project', () => {
  assert.deepEqual(refusal({ step: 0 }, { held: makeHarbor({ log: [makeMade()] }) }), [
    null,
    'The history has no such line: there is nothing to restore.',
  ]);
});

test('an own project is not due before it starts, whichever of the two is changed', () => {
  const early = ['deadline', 'the deadline cannot be before the start'];
  assert.deepEqual(
    [
      refusal({ start: '2027-02-27' }, { held: makeHarbor() }),
      refusal({ deadline: '2026-12-06' }, { held: makeHarbor() }),
    ],
    [early, early],
  );
});

test('a project of the task source is given no days, and none come to it with a step', () => {
  assert.deepEqual(
    [refusal({ start: '2026-12-07' }), refusal({ deadline: null })],
    [
      ['start', 'only a project made in Vikha has days of its own'],
      ['deadline', 'only a project made in Vikha has days of its own'],
    ],
  );
  assert.equal(changed({ name: 'Acme Shop' }, makeKnown()).project.own, undefined);
});
