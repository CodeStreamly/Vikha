// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The connections of AI clients given to the rows there are, on a real PostgreSQL: each grant one of its own, its code
 * the same one, every row kept; and the way back, which stops while it would lose what a row says.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { sql, type Kysely } from 'kysely';
import { test } from 'vitest';
import type { CodePlace } from '../../src/domain/access.ts';
import { DbAgentConnections } from '../../src/infrastructure/database/agentConnections.ts';
import { MIGRATIONS } from '../../src/infrastructure/database/connection.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { makeCodePlace } from '../access.ts';
import { makeAgentClient, makeIssuedCode, makeIssuedToken } from '../factories.ts';
import { newerThan, rollBack, runFile, twoWorkspaces, withMigrated, withWorkspace } from './databases.ts';

/** The migration that gives grants and codes their connection. */
const FILE = '20261226123047_agent_connections.sql';

/** Roll back every migration newer than this one. */
async function rolledBackToIt(db: Kysely<Database>): Promise<void> {
  for (const file of newerThan(FILE)) await rollBack(db, file);
}

/** Keep two clients' grants, each with its token and the code it was started by, and a code nobody exchanged. */
async function keepBefore(db: Kysely<Database>, workspace: string): Promise<void> {
  await sql`with client as (
      insert into agent_clients (name, redirect_uris, workspace_id)
      values ('Acme Agent', '{https://agent.acme.example/cb}', ${workspace}::uuid) returning id),
    allowed as (
      insert into agent_grants (agent_client_id, rights, resource, workspace_id)
      select id, rights, 'https://vikha.local/mcp', ${workspace}::uuid
      from client cross join (values ('read'), ('propose')) as r (rights) returning id, rights, agent_client_id),
    called as (
      insert into agent_tokens (digest, kind, expires_at, agent_grant_id, workspace_id)
      select repeat(case rights when 'read' then 'a' else 'b' end, 64), 'refresh', now(), id, ${workspace}::uuid
      from allowed)
    insert into agent_codes (digest, agent_client_id, redirect_uri, challenge, resource, rights, expires_at,
      agent_grant_id, workspace_id)
    select repeat(case rights when 'read' then 'c' else 'd' end, 64), agent_client_id, 'https://agent.acme.example/cb',
      repeat('c', 43), 'https://vikha.local/mcp', rights, now(), id, ${workspace}::uuid from allowed
    union all
    select repeat('e', 64), id, 'https://agent.acme.example/cb', repeat('c', 43), 'https://vikha.local/mcp', 'read',
      now(), null, ${workspace}::uuid from client`.execute(db);
}

/** Keep a client's code for these places. */
async function keepCode(db: Kysely<Database>, places: readonly CodePlace[]): Promise<void> {
  const client = makeAgentClient({ id: randomUUID() });
  await new DbAgentConnections(db).keepCode(
    client,
    makeIssuedCode({ client: client.id, connection: randomUUID(), places }),
  );
}

test('every grant, code and token is kept, each grant a connection of its own that its code shares', async () => {
  await withWorkspace(async (db, _url, id) => {
    await rolledBackToIt(db);
    await rollBack(db, FILE);
    await keepBefore(db, id);
    await runFile(db, join(MIGRATIONS, FILE));
    const { rows } = await sql`select g.rights, left(t.digest, 1) as token, left(c.digest, 1) as code, c.is_leaving
      from agent_grants g join agent_tokens t on t.agent_grant_id = g.id
      left join agent_codes c on c.connection_id = g.connection_id order by g.rights desc`.execute(db);
    const { rows: counted } = await sql`select (select count(distinct connection_id) from agent_grants)::int as grants,
      (select count(distinct connection_id) from agent_codes)::int as codes`.execute(db);
    assert.deepEqual(
      [rows, counted],
      [
        [
          { rights: 'read', token: 'a', code: 'c', is_leaving: false },
          { rights: 'propose', token: 'b', code: 'd', is_leaving: false },
        ],
        [{ grants: 2, codes: 3 }],
      ],
    );
  });
}, 120_000);

test('the way back stops while one code that waits is kept in two workspaces, and both rows stay', async () => {
  await withMigrated(async (db) => {
    const places = (await twoWorkspaces(db)).map((workspace) => makeCodePlace({ workspace }));
    await keepCode(db, places);
    await rolledBackToIt(db);
    await assert.rejects(rollBack(db, FILE), {
      message:
        'two workspaces keep the same 1 code(s) or token(s) of an AI client; the key on the digest alone could not keep both',
    });
    const { rows } = await sql`select count(*)::int as codes from agent_codes`.execute(db);
    assert.deepEqual(rows, [{ codes: 2 }]);
  });
}, 120_000);

test('the way back stops while a code that waits takes a client out of a workspace', async () => {
  await withWorkspace(async (db, _url, id) => {
    await keepCode(db, [makeCodePlace({ workspace: id, rights: null })]);
    await rolledBackToIt(db);
    await assert.rejects(rollBack(db, FILE), {
      message: '1 code(s) take an AI client out of a workspace; without this migration they would let it in',
    });
  });
}, 120_000);

/** The rows of the code: whether each keeps the code's own digest and started a grant. */
async function rowsOfCode(db: Kysely<Database>): Promise<unknown> {
  const own = makeIssuedCode().digest;
  const { rows } = await sql`select digest = ${own} as is_own, agent_grant_id is not null as is_used
    from agent_codes order by digest = ${own} desc`.execute(db);
  return rows;
}

test('the way back is open past a code that took a client out of a workspace and was exchanged', async () => {
  await withMigrated(async (db) => {
    const [acme, lumen] = await twoWorkspaces(db);
    await keepCode(db, [makeCodePlace({ workspace: acme, rights: null }), makeCodePlace({ workspace: lumen })]);
    await new DbAgentConnections(db).redeem(makeIssuedCode().digest, 1_800_000_000, [makeIssuedToken()]);
    await rolledBackToIt(db);
    await rollBack(db, FILE);
    assert.deepEqual(await rowsOfCode(db), [
      { is_own: true, is_used: true },
      { is_own: false, is_used: false },
    ]);
  });
}, 120_000);

test('the way back is open past a code that ran out, each of its rows kept with a digest of its own', async () => {
  await withMigrated(async (db) => {
    await sql`insert into workspaces (name, address) values ('Omega', 'omega')`.execute(db);
    await twoWorkspaces(db);
    const { rows } = await sql<{ id: string }>`select id from workspaces`.execute(db);
    await keepCode(
      db,
      rows.map(({ id }) => makeCodePlace({ workspace: id })),
    );
    await sql`update agent_codes set expires_at = now()`.execute(db);
    await rolledBackToIt(db);
    await rollBack(db, FILE);
    assert.deepEqual(await rowsOfCode(db), [
      { is_own: true, is_used: false },
      { is_own: false, is_used: false },
      { is_own: false, is_used: false },
    ]);
  });
}, 120_000);

test('the way back stops while one token is kept in two workspaces', async () => {
  await withMigrated(async (db) => {
    const places = (await twoWorkspaces(db)).map((workspace) => makeCodePlace({ workspace }));
    await keepCode(db, places);
    await new DbAgentConnections(db).redeem(makeIssuedCode().digest, 1_800_000_000, [makeIssuedToken()]);
    await rolledBackToIt(db);
    await assert.rejects(rollBack(db, FILE), { message: /^two workspaces keep the same 1 code\(s\) or token\(s\)/u });
  });
}, 120_000);

test('a connection stands in a workspace once', async () => {
  await withWorkspace(async (db, _url, id) => {
    await keepCode(db, [makeCodePlace({ workspace: id })]);
    await new DbAgentConnections(db).redeem(makeIssuedCode().digest, 1_800_000_000, [makeIssuedToken()]);
    const again = sql`insert into agent_grants (agent_client_id, connection_id, rights, resource, workspace_id)
      select agent_client_id, connection_id, rights, resource, workspace_id from agent_grants`;
    await assert.rejects(again.execute(db), /agent_grants_live_connection/u);
  });
});
