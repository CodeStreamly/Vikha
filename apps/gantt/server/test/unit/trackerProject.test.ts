// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The project of the tracker behind one of Vikha's, as the plan names it: by its key and its name there, as last read.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { recognized, type KnownProject } from '../../src/domain/projects.ts';
import { projectShown } from '../../src/domain/projectShown.ts';
import { projectsSeen } from '../../src/domain/sourcedProjects.ts';
import { makeHarbor } from '../ownProjects.ts';
import { makeKnown, makeSeen, originTasks } from '../projects.ts';

/** The website kept with these keys of its sources, none where null. */
function keyed(...keys: (string | null)[]): KnownProject {
  const sources = keys.map((key, at) => ({ id: `t-${String(at + 1)}`, name: `Site ${String(at + 1)}`, key }));
  return makeKnown({ sources: sources.map(({ key, ...one }) => (key === null ? one : { ...one, key })) });
}

test('AC7: a project names the tracker’s project behind it, the first that has a key; one without is not named', () => {
  assert.deepEqual(
    [keyed('AC'), keyed(null, 'SH', 'AC'), keyed(null), makeHarbor()].map((one) => projectShown(one).trackerProject),
    [{ key: 'AC', name: 'Site 1' }, { key: 'SH', name: 'Site 2' }, undefined, undefined],
  );
});

test('a pull tells the key of the tracker’s project, and a source met before keys were kept gets it, its name left alone', () => {
  const tasks = originTasks('Acme — Website').map((task) =>
    task.origin === undefined ? task : { ...task, origin: { ...task.origin, key: 'AC' } },
  );
  const [seen] = projectsSeen(tasks);
  assert.deepEqual(seen, makeSeen({ key: 'AC' }));
  const named = makeKnown({ name: 'Our site' });
  const [first] = recognized([named], projectsSeen(tasks), '2026-12-03');
  assert.deepEqual(first, { ...named, sources: [{ id: 't-1', name: 'Acme — Website', key: 'AC' }] });
});

test('a project whose key changed in the tracker has the new one, and is the very same while nothing changes there', () => {
  const held = makeKnown({ sources: [{ id: 't-1', name: 'Acme — Website', key: 'AC' }] });
  const [moved] = recognized([held], [makeSeen({ key: 'WEB' })], '2026-12-03');
  assert.deepEqual(moved, { ...held, sources: [{ id: 't-1', name: 'Acme — Website', key: 'WEB' }] });
  const same = [[makeSeen({ key: 'AC' })], [makeSeen()], []].map((seen) => recognized([held], seen, '2026-12-03')[0]);
  assert.deepEqual(
    same.map((one) => one === held),
    [true, true, true],
  );
});
