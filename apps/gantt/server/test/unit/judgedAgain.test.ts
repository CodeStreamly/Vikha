// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What judging a request again once it has waited asks the database for, over a whole copy: the member's place and what
 * their rights are over, never the plan drawn again.
 *
 * @remarks
 * The database answers from a script (`test/scriptedDatabase.ts`), so the statements are counted and not run.
 */
import assert from 'node:assert/strict';
import type { UnknownRow } from 'kysely';
import { test } from 'vitest';
import { membersOf, ownSignIn, teamOver } from '../../src/copySignIn.ts';
import { copyOver } from '../../src/servedCopy.ts';
import { MemoryFeed } from '../changing.ts';
import { makeSeat } from '../changingRoles.ts';
import { makeEmail } from '../factories.ts';
import { queriesOf } from '../integration/databases.ts';
import { ratesOver } from '../rates.ts';
import { scriptedDatabase } from '../scriptedDatabase.ts';
import { folder, KeptReports } from '../serving.ts';
import { FIRST_ID } from '../timeOff.ts';
import { makeTeamToml, makeWorkspaceSettings } from '../workspaces.ts';

/** The settings of Nadia's workspace. */
const SETTINGS = makeWorkspaceSettings({ origin: 'made', owner: makeEmail('nadia'), team: makeTeamToml() });

/** Its row. */
const WORKSPACE = {
  ...{ id: FIRST_ID, name: 'Acme', address: 'acme' },
  ...{ settings: SETTINGS, secrets: null },
};

/** What a statement with these words is answered with, the first that fits; nothing for any other. */
const ROWS: readonly (readonly [words: string, rows: UnknownRow[]])[] = [
  ['AS statuses', [{ statuses: [], types: [], priorities: [], choices: [] }]],
  ['from "workspace_members"', [{ ...makeSeat('dana', { role: 'manager' }) }]],
  ['from "copy_marks"', [WORKSPACE]],
  ['as "keeping"', [{ ...WORKSPACE, keeping: '' }]],
  ['from "workspaces"', [{ version: '(0,1) 700', team: SETTINGS.team }]],
];

/** How many statements it takes to open the copy and make the person's rights in it so many times, and whether they had any. */
async function judged(email: string, times: number): Promise<[statements: number, isIn: boolean]> {
  const { db } = scriptedDatabase((text) => ROWS.find(([words]) => text.includes(words))?.[1] ?? []);
  let isIn = true;
  const statements = await queriesOf(db, async (counted) => {
    const [env, reporter] = [{ CACHE_DIR: folder() }, new KeptReports()];
    const own = await ownSignIn(env, counted, reporter);
    const copy = (await copyOver(env, counted, { own, rates: ratesOver(), feed: new MemoryFeed(), reporter })).first();
    const team = teamOver(env, { own, reporter }, membersOf(counted))(copy);
    for (let n = 0; n < times; n += 1) {
      await copy.heldAsKept();
      isIn &&= (await team.rightsNow(email)) !== null;
    }
  });
  return [statements, isIn];
}

test.each([
  ['the owner', 'nadia', 3],
  ['a manager', 'dana', 5],
])('judging %s again after a wait takes a few statements, the plan as it was drawn', async (_, name, statements) => {
  const [once, twice] = [await judged(makeEmail(name), 1), await judged(makeEmail(name), 2)];
  assert.deepEqual([twice[0] - once[0], once[1], twice[1]], [statements, true, true]);
});
