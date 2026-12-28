// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The project the invented studio keeps in Vikha alone: made by the PM through the use case when the demo is, and gone
 * with the example.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { STUDIO } from '../../src/infrastructure/demo/content.ts';
import { makeNewcomer, openExample } from '../copying.ts';
import { makeAdding, makeAsked, makeHarbor, makeMaker } from '../ownProjects.ts';

test('the demo’s own project is made by the PM, on the plan with no task, and says it came with the demo', async () => {
  const { copy, projects } = await openExample({ owned: [makeAsked()] });
  const { plan } = await copy.parts().plans.last();
  const { log, ...shown } = plan.projects.find(({ own }) => own === true) ?? { id: '' };
  assert.deepEqual(shown, {
    ...{ id: 'harbor', name: 'Harbor', code: 'HARB', own: true, start: '2026-12-07', deadline: '2027-02-26' },
    ...{ priority: 0, team: [] },
  });
  assert.deepEqual(
    log?.map(({ by, action, comment }) => [by, action, comment]),
    [['pm-1', 'project.add', 'Set up with the demo']],
  );
  assert.deepEqual(projects.openedTo, [null]);
});

test('the example’s own project goes with it, and one a person made stays', async () => {
  const { copy, projects } = await openExample({ owned: [makeAsked()] });
  await copy.parts().projects.add(makeMaker(), makeAsked({ name: 'Pier' }), makeAdding());
  await copy.clearExample(makeNewcomer().email);
  const left = projects.known.filter(({ own }) => own !== undefined).map(({ id }) => id);
  assert.deepEqual(left, ['pier']);
});

test('the studio keeps its own website in Vikha alone: from a Monday four weeks back at most, due on a Friday', () => {
  const own = { ...makeHarbor(), name: 'Studio website', code: 'SITE' };
  const project = (start: string, deadline: string): unknown => ({
    ...{ name: own.name, code: own.code, formerNames: [] },
    ...{ start, deadline },
  });
  assert.deepEqual(
    [STUDIO.projects('2026-12-18'), STUDIO.projects('2026-12-21')],
    [[project('2026-11-23', '2027-02-19')], [project('2026-11-23', '2027-02-19')]],
  );
});
