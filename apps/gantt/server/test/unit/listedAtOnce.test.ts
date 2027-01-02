// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The list of a person's workspaces asks the database as often for twelve of them as for two, over a whole copy whose
 * workspaces were opened a moment before.
 *
 * @remarks
 * The database answers from a script (`test/scriptedDatabase.ts`), so the statements are counted and not run.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { UnknownRow } from 'kysely';
import { afterEach, beforeEach, test, vi } from 'vitest';
import { ownSignIn } from '../../src/copySignIn.ts';
import { WorkspaceSwitcher, type SwitcherRow } from '../../src/application/switcher.ts';
import { copyOver } from '../../src/servedCopy.ts';
import { MemoryFeed } from '../changing.ts';
import { makeSeat } from '../changingRoles.ts';
import { makeEmail } from '../factories.ts';
import { ratesOver } from '../rates.ts';
import { scriptedDatabase } from '../scriptedDatabase.ts';
import { folder, KeptReports } from '../serving.ts';
import { makeSignedIn } from '../signingIn.ts';
import { makeWorkspaceSettings } from '../workspaces.ts';

/** Nadia, who owns every workspace, and Omar, who is in each by a role of its own, a client's. */
const [NADIA, OMAR] = [makeEmail('nadia'), makeEmail('omar')];

/** The role Omar has in this workspace, as its row keeps it. */
function makeRoleRow(workspace: string): UnknownRow {
  return { workspace_id: workspace, key: 'R-1', name: 'Guests', can: {}, is_client: true, made_from: null };
}

/** The row of the workspace with this id, as any statement that reads it asks. */
function rowOf(id: string): UnknownRow {
  const settings = makeWorkspaceSettings({ origin: 'made', owner: NADIA });
  const kept = { secrets: null, keeping: '', version: '', team: null };
  return { ...{ id, name: 'Acme', address: `acme-${id}`, settings }, ...kept };
}

/** What a statement is answered with in a copy of these workspaces, by its words and by those of them it names. */
function answering(ids: readonly string[]): (text: string, values: readonly unknown[]) => UnknownRow[] {
  return (text, values) => {
    const named = ids.filter((id) => values.flat().includes(id));
    if (text.includes('from "copy_marks"')) return [];
    if (text.includes('AS statuses')) return [{ statuses: [], types: [], priorities: [], choices: [] }];
    if (text.includes('from "workspace_visits"'))
      return named.map((id) => ({ workspace_id: id, last_on: '2026-12-07' }));
    if (text.startsWith('select "workspaces"."id" from')) return ids.map((id) => ({ id }));
    if (text.includes('from "workspace_members"'))
      return named.map((id) => ({ ...makeSeat('omar', { email: OMAR, role: 'R-1' }), workspace_id: id, came: true }));
    if (text.includes('from "workspace_roles"')) return named.map(makeRoleRow);
    return text.includes('from "workspaces"') ? named.map(rowOf) : [];
  };
}

/** Whose list it is, and how many seconds after the one before. */
interface Listing {
  readonly email: string;
  readonly later: number;
}

/** What the person's list holds over this many workspaces, half of them entered by their browser, and the statements it took. */
async function listedAmong(
  many: number,
  { email, later }: Listing,
): Promise<{ readonly asked: number; readonly rows: unknown[] }> {
  const ids = Array.from({ length: many }, () => randomUUID());
  const { db, asked } = scriptedDatabase(answering(ids));
  const [env, reporter] = [{ CACHE_DIR: folder() }, new KeptReports()];
  const own = await ownSignIn(env, db, reporter);
  const copy = await copyOver(env, db, { own, rates: ratesOver(), feed: new MemoryFeed(), reporter });
  const entered = ids.slice(many / 2).map((id) => ({ id, name: 'Acme' }));
  const held = [{ person: makeSignedIn({ email }), email, name: null, entered }];
  const list = (): Promise<SwitcherRow[]> => new WorkspaceSwitcher(copy).rows(held, null);
  await list();
  vi.setSystemTime(Date.now() + later * 1000);
  const before = asked.length;
  const rows = (await list()).map(({ role, members, lastIn }) => [role, members, lastIn]);
  return { asked: asked.length - before, rows };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-07T10:00:00Z') });
});

afterEach(() => {
  vi.useRealTimers();
});

test.each([
  ['their owner, at once', { email: NADIA, later: 0 }, 'owner'],
  ['their owner a minute later, when no word on any is sure', { email: NADIA, later: 60 }, 'owner'],
  ['one in them by a role of their own', { email: OMAR, later: 60 }, 'client'],
] as const)('a list asks as many statements for twelve workspaces as for two: %s', async (_, listing, role) => {
  const [few, many] = [await listedAmong(2, listing), await listedAmong(12, listing)];
  const told = [role, 2, '2026-12-07'];
  assert.deepEqual([few.rows, many.rows], [Array(2).fill(told), Array(12).fill(told)]);
  assert.deepEqual([few.asked, many.asked], [9, 9]);
});
