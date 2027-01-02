// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Time off and what was decided about the problems pile up as a company works, so a server brings each from the database
 * once: a reading after a change brings that change alone, and answers with what a server that reads all afresh finds.
 */
import assert from 'node:assert/strict';
import type { KeptTimeOff } from '@vikha/domain';
import { sql, type Kysely } from 'kysely';
import { test } from 'vitest';
import type { KeptDecisions } from '../../src/application/ports.ts';
import type { MovedTimeOff } from '../../src/domain/keepingTimeOff.ts';
import { DbDecisions } from '../../src/infrastructure/database/decisions.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { DbTimeOff } from '../../src/infrastructure/database/timeOff.ts';
import { makeDecisionChange } from '../decisions.ts';
import { makeKeptTimeOff, makeTimeOffChange } from '../timeOff.ts';
import { bytesCounted } from './bytesRead.ts';
import { COPY_WORKSPACE, withWorkspace } from './databases.ts';

/** How many bytes the database sends while a call runs. */
const bytesOf = bytesCounted();

/** What a reading after one change may bring: less than a tenth of what the first one does. */
const LITTLE = 3_000;

/** Whether each amount is a little. */
const areLittle = (...amounts: readonly number[]): boolean[] => amounts.map((bytes) => bytes < LITTLE);

/** Dana's leave from this day, asked for. */
function makeLeave(from: string): MovedTimeOff {
  return {
    off: makeKeptTimeOff({ from, to: '2027-01-29' }),
    step: { ...makeTimeOffChange('timeOff.ask'), at: '2026-12-03T14:05' },
  };
}

/** Three hundred leaves more, each like the first. */
const MORE_LEAVES = sql`INSERT INTO time_off
    (workspace_id, person, first_day, last_day, kind, note, state, reason, asked_on)
  SELECT workspace_id, person, first_day, last_day, kind, note, state, reason, asked_on
  FROM time_off, generate_series(1, 300)`;

/** Three hundred marks more, each on a task of its own. */
const MORE_MARKS = sql`INSERT INTO item_marks (workspace_id, item, mark, is_on, at, by_person, summary, comment)
  SELECT workspace_id, 'NO-' || n, mark, is_on, at, by_person, summary, comment FROM item_marks, generate_series(1, 300) AS n`;

/** Every time off as a server that has read none finds it. */
const leavesAfresh = (db: Kysely<Database>): Promise<readonly KeptTimeOff[]> => new DbTimeOff(db, COPY_WORKSPACE).all();

/** Every decision as a server that has read none finds it. */
const decidedAfresh = (db: Kysely<Database>): Promise<KeptDecisions> => new DbDecisions(db, COPY_WORKSPACE).all();

test('a leave added, changed or taken out among many is read alone, and the list is as one read afresh', async () => {
  await withWorkspace(async (db) => {
    const store = new DbTimeOff(db, COPY_WORKSPACE);
    await store.add(makeLeave('2027-01-11'));
    await MORE_LEAVES.execute(db);
    const [first, again] = [await bytesOf(() => store.all()), await bytesOf(() => store.all())];
    const { id } = await store.add(makeLeave('2027-01-04'));
    const added = await bytesOf(() => store.all());
    const afterAdding = [await store.all(), await leavesAfresh(db)] as const;
    await sql`UPDATE time_off_log SET comment = 'agreed' WHERE time_off_id = ${id}`.execute(db);
    const changed = await bytesOf(() => store.all());
    const afterChange = [await store.all(), await leavesAfresh(db)] as const;
    await sql`DELETE FROM time_off WHERE id = ${id}`.execute(db);
    const [left] = await store.all();
    assert.deepEqual(areLittle(first, again, added, changed), [false, true, true, true]);
    assert.deepEqual([afterAdding[0], afterChange[0]], [afterAdding[1], afterChange[1]]);
    assert.deepEqual(
      [afterAdding[0].length, afterChange[0][0]?.log[0]?.comment, left?.from],
      [302, 'agreed', '2027-01-11'],
    );
  });
});

test('a mark set among many is read alone, and the last word on each is as one read afresh', async () => {
  await withWorkspace(async (db) => {
    const store = new DbDecisions(db, COPY_WORKSPACE);
    const entry = { ...makeDecisionChange('item.mark' as const), at: '2026-12-03T14:05' };
    await store.keepMark({ item: 'AC-1', mark: 'shared', isOn: true, entry });
    await MORE_MARKS.execute(db);
    const [first, again] = [await bytesOf(() => store.all()), await bytesOf(() => store.all())];
    await store.keepMark({ item: 'AC-1', mark: 'shared', isOn: false, entry });
    const set = await bytesOf(() => store.all());
    const { marks } = await store.all();
    assert.deepEqual(areLittle(first, again, set), [false, true, true]);
    assert.deepEqual([marks.length, marks.at(-1)], [301, { item: 'AC-1', mark: 'shared', isOn: false }]);
    assert.deepEqual(await store.all(), await decidedAfresh(db));
  });
});
