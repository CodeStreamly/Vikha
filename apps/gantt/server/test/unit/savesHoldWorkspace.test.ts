// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Each save in a workspace holds the workspace's row before anything else, so a save and a delete of the workspace, or of
 * the example in it, never wait for each other; a save in a workspace that is kept no more is refused there.
 *
 * @remarks
 * The database is a stand-in that finds nothing, the workspace neither; the two at once on the real one are in
 * `test/integration/savedWhileDeleted.test.ts`.
 */
import assert from 'node:assert/strict';
import type { CostAction } from '@vikha/domain';
import type { Kysely } from 'kysely';
import { test } from 'vitest';
import { NO_WORKSPACE, RefusedError } from '../../src/domain/recording.ts';
import { DbAgentAccess } from '../../src/infrastructure/database/access.ts';
import { DbCosts } from '../../src/infrastructure/database/costs.ts';
import { DbDecisions } from '../../src/infrastructure/database/decisions.ts';
import { DbRoles } from '../../src/infrastructure/database/keptRoles.ts';
import { DbMembers } from '../../src/infrastructure/database/members.ts';
import { DbPayments } from '../../src/infrastructure/database/payments.ts';
import { DbCards } from '../../src/infrastructure/database/personCards.ts';
import { DbProfiles } from '../../src/infrastructure/database/profiles.ts';
import { DbProjects } from '../../src/infrastructure/database/projects.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { DbSettings } from '../../src/infrastructure/database/stores.ts';
import { DbTakenEvents } from '../../src/infrastructure/database/takenEvents.ts';
import { DbTimeOff } from '../../src/infrastructure/database/timeOff.ts';
import { readAt } from '../calendars.ts';
import { makeRoleChange } from '../changingRoles.ts';
import { makeAgentClient, makeEmail, makeLogEntry, makeStoredTool } from '../factories.ts';
import { scriptedDatabase } from '../scriptedDatabase.ts';
import { importedDoc } from '../support.ts';
import { FIRST_ID, makeKeptTimeOff, makeTimeOffChange } from '../timeOff.ts';

/** The workspace saved in. */
const SCOPE = scopeFor('workspace-1');

/** A record as somebody opened it. */
const OPENED = { id: FIRST_ID, seen: 1 };

/** The statement that holds the workspace. */
const HELD = 'SELECT id FROM workspaces WHERE id = $1::uuid FOR KEY SHARE';

/** The first step of time off asked for. */
const ASKED = { ...makeTimeOffChange('timeOff.ask'), at: '2026-12-03T14:05' };

/** A line of a procurement's history. */
const BOUGHT = makeLogEntry<CostAction>('cost.add');

/** A change nobody asks for: the save is refused before it. */
function neverMade(): never {
  throw new Error('it is not to be made');
}

test.each<[string, (db: Kysely<Database>) => Promise<unknown>]>([
  ['the payments of a file', (db) => new DbPayments(db, SCOPE).load(importedDoc(), '2026-12-01T10:00')],
  ['what was said of a payment', (db) => new DbPayments(db, SCOPE).keepSaid(OPENED, makeLogEntry('payment.notCome'))],
  ['a procurement', (db) => new DbCosts(db, SCOPE).keep(makeStoredTool(), BOUGHT, 0)],
  ['a procurement deleted', (db) => new DbCosts(db, SCOPE).remove(OPENED, BOUGHT)],
  ['a procurement brought back', (db) => new DbCosts(db, SCOPE).restore(OPENED, BOUGHT)],
  ['time off asked for', (db) => new DbTimeOff(db, SCOPE).add({ off: makeKeptTimeOff(), step: ASKED })],
  ['time off decided', (db) => new DbTimeOff(db, SCOPE).move(OPENED, neverMade)],
  ['what a calendar held', (db) => new DbTakenEvents(db, SCOPE).take('team-calendar', [], readAt())],
  ['a card', (db) => new DbCards(db, SCOPE).change(OPENED, neverMade)],
  ['a project made', (db) => new DbProjects(db, SCOPE).add(neverMade, null)],
  ['a project changed', (db) => new DbProjects(db, SCOPE).change(OPENED, neverMade)],
  ['the settings', (db) => new DbSettings(db, SCOPE).keep('{}', null)],
  ['an outside AI client', (db) => new DbAgentAccess(db, SCOPE).addClient(makeAgentClient())],
  ['a name', (db) => new DbProfiles(db, SCOPE).keep(makeEmail(), { name: 'Dana Reyes' })],
  [
    'a mark on a task',
    (db) =>
      new DbDecisions(db, SCOPE).keepMark({
        item: 'AC-1',
        mark: 'shared',
        isOn: true,
        entry: makeLogEntry('item.mark'),
      }),
  ],
])('%s is kept once the workspace is held, and refused where there is none', async (_what, save) => {
  const { db, asked } = scriptedDatabase(() => []);
  await assert.rejects(save(db), new RefusedError(NO_WORKSPACE));
  assert.deepEqual(
    asked.map(({ text }) => text),
    [HELD],
  );
});

test('the projects read of the tasks are kept once the workspace is held, and where there is none nothing is', async () => {
  const { db, asked } = scriptedDatabase(() => []);
  const kept = await new DbProjects(db, SCOPE).keep((known) => known);
  assert.deepEqual([kept, asked[0]?.text], [[], HELD]);
});

test.each<[string, (db: Kysely<Database>) => Promise<unknown>]>([
  [
    'who is in the workspace',
    (db) =>
      new DbMembers(db, neverMade).change('workspace-1', {
        email: makeEmail(),
        by: makeEmail(),
        note: '',
        judge: neverMade,
      }),
  ],
  ['a role', (db) => new DbRoles(db, neverMade).change('workspace-1', makeRoleChange('role.add', neverMade))],
])(
  'a change of %s waits its turn on the workspace, and where there is none is refused with nothing after',
  async (_what, save) => {
    const { db, asked } = scriptedDatabase(() => []);
    await assert.rejects(save(db), new RefusedError(NO_WORKSPACE));
    assert.equal(asked.at(-1)?.text, 'SELECT id FROM workspaces WHERE id = $1::uuid FOR NO KEY UPDATE');
  },
);
