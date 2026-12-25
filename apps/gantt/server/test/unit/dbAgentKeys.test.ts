// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the store of the agent keys asks the database (#417): the workspace's row held before the key's and before the
 * history's, in a delete of the workspace too, and what an act answers when a row is not there.
 *
 * @remarks
 * The database is a script here; the real one is in `test/integration/agentKeys.test.ts`.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'vitest';
import { DbAgentKeys } from '../../src/infrastructure/database/agentKeys.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import { DbWorkspaces } from '../../src/infrastructure/database/workspaces.ts';
import { Sealer } from '../../src/infrastructure/sealing.ts';
import { makeKeySet } from '../agentKeys.ts';
import { scriptedDatabase } from '../scriptedDatabase.ts';
import { makeKey } from '../workspaces.ts';

/** The workspace whose key is kept. */
const ACME = randomUUID();

/** The new key's digest. */
const DIGEST = 'b'.repeat(64);

/** The mark of the key kept, as the database writes one. */
const MARK = '2026-12-03T18:15:00.000001Z';

/** The key as the database answers it. */
const KEPT = { by: 'Dana', at: '2026-12-03T18:15:00Z', mark: MARK };

/** Which of the rows an act needs are there. */
interface There {
  readonly workspace: boolean;
  readonly key: boolean;
}

/** The store of Acme's key over a database where these rows are, and what it was asked, each statement by its start. */
function makeStore({ workspace, key }: There) {
  const { db, asked } = scriptedDatabase((text) => {
    if (text.includes('FROM workspaces')) return workspace ? [{ id: ACME }] : [];
    return key && text.includes('agent_key') ? [KEPT] : [];
  });
  const steps = (): string[] =>
    asked.map(({ text }) => /^\w+ (?:INTO |FROM |into |id FROM )?"?\w+/u.exec(text)?.[0] ?? text);
  return { keys: new DbAgentKeys(db, scopeFor(ACME)), asked, steps };
}

/** Each act, over the key with this mark. */
const ACTS: readonly [string, (keys: DbAgentKeys, seen: string) => Promise<unknown>][] = [
  ['add', (keys) => keys.add(DIGEST, makeKeySet())],
  ['replace', (keys, seen) => keys.replace(DIGEST, makeKeySet(), seen)],
  ['drop', (keys, seen) => keys.drop(makeKeySet().line, seen)],
];

test('an act holds the workspace’s row first, then changes the key, then writes its line and tells of it', async () => {
  const all: unknown[] = [];
  for (const [, act] of ACTS) {
    const { keys, steps } = makeStore({ workspace: true, key: true });
    all.push([await act(keys, MARK), ...steps()]);
  }
  const [held, line, told] = ['SELECT id FROM workspaces', 'insert into "workspace_log', 'SELECT pg_notify'];
  assert.deepEqual(all, [
    [KEPT, held, 'INSERT INTO agent_key', line, told],
    [KEPT, held, 'UPDATE agent_key', line, told],
    [null, held, 'DELETE FROM agent_key', line, told],
  ]);
});

test('an act lets others act on the workspace’s rows meanwhile, and only its delete wait', async () => {
  const { keys, asked } = makeStore({ workspace: true, key: true });
  await keys.replace(DIGEST, makeKeySet(), MARK);
  assert.equal(asked[0]?.text, 'SELECT id FROM workspaces WHERE id = $1::uuid FOR KEY SHARE');
});

test.for(ACTS)(
  '%s answers gone where the workspace’s row is not there, and asks nothing of the key',
  async ([, act]) => {
    const { keys, steps } = makeStore({ workspace: false, key: true });
    assert.equal(await act(keys, MARK), 'gone');
    assert.deepEqual(steps(), ['SELECT id FROM workspaces', 'SELECT pg_notify']);
  },
);

test.for(ACTS)('%s answers changed where it changed no key, and writes no line', async ([, act]) => {
  const { keys, steps } = makeStore({ workspace: true, key: false });
  assert.equal(await act(keys, MARK), 'changed');
  assert.equal(steps().includes('insert into "workspace_log'), false);
});

test('a mark no key can have is not sent to the database, which would refuse some of them', async () => {
  const seen: unknown[] = [];
  for (const mark of [MARK, 'mark\u0000', '', `${MARK}Z`]) {
    const { keys, asked } = makeStore({ workspace: true, key: false });
    await keys.replace(DIGEST, makeKeySet(), mark);
    seen.push(asked[1]?.values.at(-1));
  }
  assert.deepEqual(seen, [MARK, null, null, null]);
});

test('a delete of the workspace holds its row before it deletes any other, as an act on the key does', async () => {
  const { db, asked } = scriptedDatabase(() => []);
  await new DbWorkspaces(db, new Sealer(makeKey())).wipe(ACME);
  const [first, second] = asked.map(({ text }) => text);
  assert.equal(first, 'SELECT id FROM workspaces WHERE id = $1::uuid FOR UPDATE');
  assert.match(second ?? '', /^WITH .* DELETE FROM workspaces WHERE id = \$\d+::uuid$/u);
});
