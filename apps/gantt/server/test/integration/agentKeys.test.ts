// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Each workspace's agent key on a real PostgreSQL (#417): kept, replaced and removed apart from the others', with who
 * set it and when, only as the one who asks saw it, each change with its line in the history or not at all, also when
 * two act at once or the workspace is deleted meanwhile; issued on the page for a workspace whose copy lost its first
 * one; and the way back of its migration.
 */
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { sql, type Kysely } from 'kysely';
import { test, vi } from 'vitest';
import { z } from 'zod';
import type { KeySet } from '../../src/application/agentKeyPorts.ts';
import { DbAgentKeys } from '../../src/infrastructure/database/agentKeys.ts';
import { MIGRATIONS } from '../../src/infrastructure/database/connection.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { holdToDelete } from '../../src/infrastructure/database/workspaceRow.ts';
import { DbWorkspaces } from '../../src/infrastructure/database/workspaces.ts';
import { Sealer } from '../../src/infrastructure/sealing.ts';
import { posted, toCopy, toolsWith } from '../authorizing.ts';
import { makeEmail } from '../factories.ts';
import { makeKey } from '../workspaces.ts';
import { AcmeBrowser, wiredCopy } from './acmeCopy.ts';
import {
  COPY_WORKSPACE,
  newerThan,
  rollBack,
  runFile,
  twoWorkspaces,
  withMigrated,
  withWorkspace,
} from './databases.ts';

vi.mock('../../src/infrastructure/http.ts', async (original) => (await import('./offline.ts')).offline(original));

/** The migration that adds who set a key. */
const ISSUED_BY = '20261224154311_agent_key_issued_by.sql';

/** Two digests as keys are kept. */
const [FIRST, NEXT] = ['a'.repeat(64), 'b'.repeat(64)];

/** What two acts at once come to: one refused, one done. */
const CHANGED_ONE = ['changed', 'kept'];

/** A key set by this person, and its line in the history. */
function makeSet(by: string, comment = ''): KeySet {
  return { by, line: { by: makeEmail(by), comment, summary: 'Agent key: set' } };
}

/** The lines of every workspace's history, oldest first: the workspace, who and what. */
async function linesIn(db: Kysely<Database>): Promise<unknown[]> {
  const lines = await db.selectFrom('workspace_log').selectAll().orderBy('created_at').execute();
  return lines.map((line) => [line.workspace_id, line.by_person, line.summary]);
}

/**
 * How many locks wait for the transaction this connection is in.
 *
 * @remarks
 * From `pg_locks`, which is read anew each time: `pg_stat_activity` stays as a transaction first read it.
 */
async function waitingFor(trx: Kysely<Database>): Promise<number | undefined> {
  const { rows } = await sql<{ waiting: number }>`
    SELECT count(*)::int AS waiting FROM pg_locks
    WHERE NOT granted AND pg_backend_pid() = ANY (pg_blocking_pids(pid))`.execute(trx);
  return rows[0]?.waiting;
}

/** The answer to a workspace made: its id. */
const MADE = z.object({ workspace: z.object({ id: z.string() }) });

/** The answer to a key issued. */
const ISSUED = z.object({
  ...{ state: z.literal('kept'), set: z.object({ by: z.string() }), mark: z.string(), key: z.string() },
});

/** Two workspaces, Acme and Lumen Works: the store of each one's key, and their ids. */
async function makeBoth(db: Kysely<Database>) {
  const ids = await twoWorkspaces(db);
  const [acme, lumen] = [new DbAgentKeys(db, scopeFor(ids[0])), new DbAgentKeys(db, scopeFor(ids[1]))];
  return { acme, lumen, ids };
}

/** The mark of the key kept; empty with none. */
async function markIn(keys: DbAgentKeys): Promise<string> {
  return (await keys.kept())?.mark ?? '';
}

/** What acts came to: `kept` for a key an act kept, else its own answer. */
function outcomes(answers: readonly unknown[]): unknown[] {
  return answers.map((answer) => (typeof answer === 'object' && answer !== null ? 'kept' : answer));
}

test('a key is added only where none is kept, and replaced or removed only as it was seen, in its workspace alone', async () => {
  await withMigrated(async (db) => {
    const { acme, lumen } = await makeBoth(db);
    const lee = makeSet('Lee');
    await acme.add(FIRST, makeSet('Dana'));
    const ofAcme = await markIn(acme);
    const done: unknown[] = [await lumen.kept(), await lumen.replace(NEXT, lee, ofAcme), await lumen.add(FIRST, lee)];
    const seen = await markIn(lumen);
    done.push(await lumen.add(NEXT, lee), await lumen.replace(NEXT, lee, seen), await lumen.replace(FIRST, lee, seen));
    done.push(await lumen.drop(lee.line, seen), await lumen.digest());
    const next = await markIn(lumen);
    done.push(await lumen.drop(lee.line, next), await lumen.drop(lee.line, next), await lumen.digest());
    assert.deepEqual(outcomes(done), [
      ...[null, 'changed', 'kept'],
      ...['changed', 'kept', 'changed'],
      ...['changed', NEXT],
      ...[null, 'changed', null],
    ]);
    assert.deepEqual([await acme.digest(), await markIn(acme)], [FIRST, ofAcme]);
  });
});

test('a change is told in the history of its own workspace, and what changes nothing is not', async () => {
  await withMigrated(async (db) => {
    const { acme, lumen, ids } = await makeBoth(db);
    await acme.replace(NEXT, makeSet('Dana'), '2026-12-03T18:15:00.000001Z');
    await lumen.drop(makeSet('Lee').line, '');
    await lumen.add(FIRST, makeSet('Lee'));
    await acme.add(FIRST, makeSet('Dana'));
    await acme.add(NEXT, makeSet('Omar'));
    await acme.drop(makeSet('Nadia').line, await markIn(acme));
    const [ofAcme, ofLumen] = ids;
    assert.deepEqual(await linesIn(db), [
      [ofLumen, makeEmail('Lee'), 'Agent key: set'],
      [ofAcme, makeEmail('Dana'), 'Agent key: set'],
      [ofAcme, makeEmail('Nadia'), 'Agent key: set'],
    ]);
  });
});

test('with a line the history cannot keep, the key stays as it was', async () => {
  await withWorkspace(async (db) => {
    const keys = new DbAgentKeys(db, COPY_WORKSPACE);
    const refused = makeSet('Dana', 'a'.repeat(2001));
    const states: unknown[] = [];
    await assert.rejects(keys.add(FIRST, refused), /workspace_log_comment_check/);
    states.push(await keys.digest());
    await keys.add(FIRST, makeSet('Dana'));
    const seen = await markIn(keys);
    await assert.rejects(keys.replace(NEXT, refused, seen), /workspace_log_comment_check/);
    await assert.rejects(keys.drop(refused.line, seen), /workspace_log_comment_check/);
    states.push(await keys.digest(), await markIn(keys), (await linesIn(db)).length);
    assert.deepEqual(states, [null, FIRST, seen, 1]);
  });
});

test('who set the key and when are read back, change with the next key, and are null for a key from before', async () => {
  await withWorkspace(async (db) => {
    const keys = new DbAgentKeys(db, COPY_WORKSPACE);
    await keys.add(FIRST, makeSet('Dana'));
    await sql`update agent_key set updated_at = '2026-12-01T09:30:15.5+02:00'`.execute(db);
    const first = await keys.kept();
    await keys.replace(NEXT, makeSet('Nadia'), '2026-12-01T07:30:15.500000Z');
    const next = await keys.kept();
    await sql`update agent_key set issued_by = null, updated_at = '2026-12-02T10:00:00.000001Z'`.execute(db);
    assert.deepEqual([next?.by, next?.at === first?.at, next?.mark === first?.mark], ['Nadia', false, false]);
    assert.deepEqual(first, { by: 'Dana', at: '2026-12-01T07:30:15Z', mark: '2026-12-01T07:30:15.500000Z' });
    const before = { by: null, at: '2026-12-02T10:00:00Z', mark: '2026-12-02T10:00:00.000001Z' };
    assert.deepEqual(await keys.kept(), before);
  });
});

test('an act answers the key as it kept it, the same as a read after it', async () => {
  await withWorkspace(async (db) => {
    const keys = new DbAgentKeys(db, COPY_WORKSPACE);
    const added = await keys.add(FIRST, makeSet('Dana'));
    assert.deepEqual(added, await keys.kept());
    const replaced = await keys.replace(NEXT, makeSet('Nadia'), await markIn(keys));
    assert.deepEqual(replaced, await keys.kept());
  });
});

test('of two acts at once on the key both saw one is done, and only its line is kept', async () => {
  await withWorkspace(async (db) => {
    const keys = new DbAgentKeys(db, COPY_WORKSPACE);
    const added = await Promise.all([keys.add(FIRST, makeSet('Dana')), keys.add(NEXT, makeSet('Nadia'))]);
    const seen = await markIn(keys);
    const replaced = await Promise.all([
      keys.replace('c'.repeat(64), makeSet('Dana'), seen),
      keys.replace('d'.repeat(64), makeSet('Nadia'), seen),
    ]);
    assert.deepEqual([outcomes(added).sort(), outcomes(replaced).sort()], [CHANGED_ONE, CHANGED_ONE]);
    assert.equal((await linesIn(db)).length, 2);
  });
});

test('a mark no key has, one a query cannot carry too, changes nothing', async () => {
  await withWorkspace(async (db) => {
    const keys = new DbAgentKeys(db, COPY_WORKSPACE);
    await keys.add(FIRST, makeSet('Dana'));
    const marks = ['', 'mark-1', '2026-12-03', `${await markIn(keys)}\u0000`];
    const answers: unknown[] = [];
    for (const mark of marks) answers.push(await keys.replace(NEXT, makeSet('Nadia'), mark));
    assert.deepEqual([answers, await keys.digest()], [marks.map(() => 'changed'), FIRST]);
  });
});

test('in a workspace deleted meanwhile, as in a copy that holds none, every act is refused as gone, and no line is kept', async () => {
  await withMigrated(async (db) => {
    const { lumen, ids } = await makeBoth(db);
    const lee = makeSet('Lee');
    await lumen.add(FIRST, lee);
    const seen = await markIn(lumen);
    await new DbWorkspaces(db, new Sealer(makeKey())).wipe(ids[1]);
    const answers = [
      await lumen.add(NEXT, lee),
      await lumen.replace(NEXT, lee, seen),
      await lumen.drop(lee.line, seen),
    ];
    answers.push(await new DbAgentKeys(db, scopeFor(null)).add(FIRST, lee));
    assert.deepEqual([answers, await linesIn(db)], [['gone', 'gone', 'gone', 'gone'], []]);
  });
});

test('a key replaced while its workspace is being deleted waits for the delete, and is then refused as gone', async () => {
  await withMigrated(async (db) => {
    const { acme, ids } = await makeBoth(db);
    const scope = scopeFor(ids[0]);
    await sql`insert into agent_key (id, digest, workspace_id) values (1, ${FIRST}, ${scope})`.execute(db);
    const seen = await markIn(acme);
    const { replaced } = await db.transaction().execute(async (trx) => {
      await holdToDelete({ db: trx, scope });
      const waiting = acme.replace(NEXT, makeSet('Dana'), seen);
      await vi.waitFor(async () => {
        assert.equal(await waitingFor(trx), 1);
      }, 5_000);
      await sql`delete from agent_key where workspace_id = ${scope}`.execute(trx);
      await sql`delete from workspaces where id = ${scope}`.execute(trx);
      return { replaced: waiting };
    });
    assert.equal(await replaced, 'gone');
  });
});

test('the schema refuses a key set by nobody', async () => {
  await withWorkspace(async (db) => {
    await assert.rejects(
      new DbAgentKeys(db, COPY_WORKSPACE).add(FIRST, { ...makeSet('Dana'), by: '' }),
      /agent_key_issued_by_check/,
    );
  });
});

test('the migration keeps a key from before, and its way back stops while a key says who set it', async () => {
  await withWorkspace(async (db) => {
    for (const file of [...newerThan(ISSUED_BY), ISSUED_BY]) await rollBack(db, file);
    await sql`insert into agent_key (id, digest, workspace_id) values (1, ${FIRST}, ${COPY_WORKSPACE})`.execute(db);
    await runFile(db, join(MIGRATIONS, ISSUED_BY));
    const keys = new DbAgentKeys(db, COPY_WORKSPACE);
    const before = [await keys.digest(), (await keys.kept())?.by];
    await rollBack(db, ISSUED_BY);
    await runFile(db, join(MIGRATIONS, ISSUED_BY));
    await keys.replace(NEXT, makeSet('Dana'), await markIn(keys));
    await assert.rejects(rollBack(db, ISSUED_BY), { message: 'agent_key keeps who issued a key; it would be lost' });
    assert.deepEqual([before, await keys.digest()], [[FIRST, null], NEXT]);
  });
}, 60_000);

test('with the first workspace deleted, the owner of the second issues its key, and an agent opens it with that', async () => {
  await withMigrated(async (_db, url) => {
    const copy = await wiredCopy(url);
    try {
      const browser = new AcmeBrowser(copy.app);
      await browser.send('POST /api/who', posted('/api/who', { name: 'Dana' }));
      const made = await browser.send('POST /api/workspaces', posted('/api/workspaces', { name: 'Lumen Works' }));
      const path = `/api/workspaces/${MADE.parse(JSON.parse(made)).workspace.id}/agent-key`;
      const name = copy.services.workspace.held()?.name;
      await browser.send('POST /api/workspace/delete', posted('/api/workspace/delete', { name }));
      const issued = ISSUED.parse(JSON.parse(await browser.send('issue', toCopy(path, { method: 'POST' }))));
      const opened = (await copy.app.fetch(toolsWith(issued.key))).status;
      const seen = encodeURIComponent(issued.mark);
      await browser.send('remove', toCopy(`${path}?seen=${seen}`, { method: 'DELETE' }));
      const refused = (await copy.app.fetch(toolsWith(issued.key))).status;
      assert.deepEqual(
        [browser.answers.map(({ status }) => status), issued.set.by, opened, refused],
        [[200, 201, 204, 200, 200], 'Dana', 200, 401],
      );
    } finally {
      await copy.db.destroy();
    }
  });
}, 60_000);
