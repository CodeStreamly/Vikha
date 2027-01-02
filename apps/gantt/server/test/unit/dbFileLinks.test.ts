// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the links to a file ask the database: a link taken by one statement that says it was not taken and has not ended,
 * and those that ended dropped as a new one is kept.
 *
 * @remarks
 * The database is a stand-in; the statements on a real one are in `test/integration/fileLinks.test.ts`.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { RefusedError } from '../../src/domain/recording.ts';
import { DbFileLinks } from '../../src/infrastructure/database/fileLinks.ts';
import { makeEmail } from '../factories.ts';
import { makeFileLink } from '../fileLinks.ts';
import { scriptedDatabase } from '../scriptedDatabase.ts';

test('AC3: a link is taken by one statement, which takes none that was taken or has ended', async () => {
  const link = makeFileLink({ of: 'project', project: 'site' });
  const { db, asked } = scriptedDatabase(() => [{ ...link }]);
  const taken = await new DbFileLinks(db).take('digest-1', 1_800_000_000);
  const conditions = asked.map(({ text }) => /where (.+) returning/iu.exec(text)?.[1]);
  assert.deepEqual(
    [taken, conditions],
    [link, ['"digest" = $2 and "used_at" is null and "expires_at" > to_timestamp($3)']],
  );
  assert.deepEqual(asked[0]?.values, [1_800_000_000, 'digest-1', 1_800_000_000]);
});

test('AC3: a link the statement takes nothing for is none', async () => {
  const { db } = scriptedDatabase(() => []);
  assert.equal(await new DbFileLinks(db).take('digest-1', 1_800_000_000), null);
});

/** When a link is made at this second, when it ends, and since when the files of everything are remembered. */
const TIMES = { now: 1_800_000_000, until: 1_800_000_600, remembered: 1_799_913_600 };

test('AC1: a new link is kept with what it is to, after those that ended were dropped, but the dumps of the last day', async () => {
  const { db, asked } = scriptedDatabase(() => []);
  const link = makeFileLink({ of: 'project', project: 'site' });
  await new DbFileLinks(db).keep('digest-1', link, TIMES);
  assert.deepEqual(
    asked.map(({ text, values }) => [text.split(' ').slice(0, 3).join(' '), values]),
    [
      ['delete from "file_links"', [1_800_000_000, 1_799_913_600]],
      ['insert into "file_links"', ['workspace-1', 'digest-1', 'project', 'site', 'client-2', null, 1_800_000_600]],
    ],
  );
  const dropped = / where (.+)$/u.exec(asked[0]?.text ?? '')?.[1];
  assert.equal(dropped, '"expires_at" <= to_timestamp($1) and ("dump_at" is null or "dump_at" <= to_timestamp($2))');
});

test('AC3: a link kept for a workspace deleted meanwhile is refused, never an error nobody expected', async () => {
  const gone = Object.assign(new Error('violates foreign key constraint'), {
    code: '23503',
    constraint: 'file_links_workspace_id_fkey',
  });
  const { db } = scriptedDatabase((text) => {
    if (text.startsWith('insert')) throw gone;
    return [];
  });
  await assert.rejects(new DbFileLinks(db).keep('digest-1', makeFileLink(), TIMES), RefusedError);
});

test.each([
  ['one of this moment was given', [{ digest: 'digest-1' }], true],
  ['none was', [], false],
])('AC5: a file of everything is known by its moment: %s', async (_, rows, isGiven) => {
  const { db, asked } = scriptedDatabase(() => rows);
  const at = '2027-01-15T08:00:00.000Z';
  assert.deepEqual([await new DbFileLinks(db).hasGiven(at), asked[0]?.values[0]], [isGiven, at]);
});

test('AC6: a file given is a line in the history and its moment beside its link, once the workspace is held', async () => {
  const { db, asked } = scriptedDatabase(() => [{ id: 'workspace-1' }]);
  const given = { digest: 'digest-1', workspace: 'workspace-1', dumpAt: '2027-01-15T08:00:00.000Z' };
  const line = { by: makeEmail(), comment: '', summary: 'Agent: saved a copy of all the data of this Vikha' };
  await new DbFileLinks(db).give(given, line);
  const kept = asked.map(({ text }) => /^(insert into|update) "(\w+)"/u.exec(text)?.[2]).filter((table) => table);
  const marked = asked.find(({ text }) => text.startsWith('update "file_links"'));
  assert.deepEqual(
    [kept, marked?.values, marked?.text.split(' where ')[1]],
    [['workspace_log', 'file_links'], [given.dumpAt, given.digest], '"digest" = $2'],
  );
});
