// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * One client of AI let into workspaces of a real PostgreSQL by codes exchanged, and where it stands after each write.
 */
import { randomUUID } from 'node:crypto';
import { sql, type Kysely } from 'kysely';
import type { PlacesMove } from '../../src/application/accessPorts.ts';
import type { CodePlace, Grant, GrantPerson, IssuedToken } from '../../src/domain/access.ts';
import { DbAgentConnections } from '../../src/infrastructure/database/agentConnections.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { makeCodePlace } from '../access.ts';
import { makeAgentClient, makeEmail, makeGrantPerson, makeIssuedCode, makeIssuedToken } from '../factories.ts';
import { twoWorkspaces } from './databases.ts';

/** The stopped clock's second. */
export const NOW = 1_800_000_000;

/** The digest of the `n`th token. */
export const digestOf = (n: number): string => makeIssuedToken(n).digest;

/** The access token `n` and the refresh token `n + 1`. */
export function tokensOf(n: number): IssuedToken[] {
  return [makeIssuedToken(n), makeIssuedToken(n + 1, { kind: 'refresh', expiresAt: NOW + 7200 })];
}

/** One client of the copy: what it is let into by codes and where it works, over this database. */
export class LetIn {
  readonly db: Kysely<Database>;
  readonly whole: DbAgentConnections;
  readonly client = makeAgentClient({ id: randomUUID() });
  readonly #mark: string;
  #codes = 0;

  /** No code yet; its codes' digests begin with this hex digit, another client's with another. */
  constructor(db: Kysely<Database>, mark = 'c') {
    this.db = db;
    this.#mark = mark;
    this.whole = new DbAgentConnections(db);
  }

  /** A code kept that lets it into these places, not exchanged: its digest and the connection it starts. */
  async asked(
    places: readonly CodePlace[],
    resource?: string,
  ): Promise<{ readonly digest: string; readonly connection: string }> {
    const connection = randomUUID();
    this.#codes += 1;
    const digest = String(this.#codes).padStart(64, this.#mark);
    const code = makeIssuedCode({ digest, client: this.client.id, connection, places });
    await this.whole.keepCode(this.client, resource === undefined ? code : { ...code, resource });
    return { digest, connection };
  }

  /** Let into these places by a code exchanged for the tokens `n` (access) and `n + 1` (refresh): the connection. */
  async into(places: readonly CodePlace[], n: number, resource?: string): Promise<string> {
    const { digest, connection } = await this.asked(places, resource);
    await this.whole.redeem(digest, NOW, tokensOf(n));
    return connection;
  }

  /** Every live grant of it. */
  grants(): Promise<Grant[]> {
    return this.whole.ofClient(this.client.id);
  }

  /** Where the client works, `<name of the workspace> <rights> <person>`, by name. */
  async stands(): Promise<string[]> {
    const { rows } = await sql<{ one: string }>`select concat_ws(' ', w.name, g.rights, g.person_name) as one
      from agent_grants g join workspaces w on w.id = g.workspace_id
      where g.revoked_at is null and g.agent_client_id = ${this.client.id}::uuid order by w.name, g.person_name`.execute(
      this.db,
    );
    return rows.map((row) => row.one);
  }

  /** How many workspaces this token works in at this moment; null when nobody issued it. */
  async worksIn(n: number, at = NOW): Promise<number | null> {
    return (await this.whole.token(digestOf(n), at))?.grants.length ?? null;
  }
}

/** The client let into Acme to propose and into Lumen Works to read, both by Dana, with the tokens 1 and 2. */
export async function inBoth(db: Kysely<Database>): Promise<{
  readonly client: LetIn;
  readonly connection: string;
  readonly acme: string;
  readonly lumen: string;
  readonly asked: PlacesMove;
}> {
  const [acme, lumen] = await twoWorkspaces(db);
  const client = new LetIn(db);
  const person = makeGrantPerson();
  const was = [
    { workspace: acme, rights: 'propose' },
    { workspace: lumen, rights: 'read' },
  ] as const;
  const connection = await client.into(
    was.map((place) => makeCodePlace({ ...place, person })),
    1,
  );
  const known = was.map(({ workspace }) => ({ workspace, person }));
  return { client, connection, acme, lumen, asked: { connection, known, was, to: was, at: NOW } };
}

/** The client let into Acme alone by Dana, with the tokens 1 and 2, and its move into Lumen Works as well. */
export async function addingLumen(db: Kysely<Database>): Promise<{
  readonly client: LetIn;
  readonly acme: string;
  readonly lumen: string;
  readonly person: GrantPerson;
  readonly asked: PlacesMove;
}> {
  const [acme, lumen] = await twoWorkspaces(db);
  const [client, person] = [new LetIn(db), makeGrantPerson()];
  const connection = await client.into([makeCodePlace({ workspace: acme, person })], 1);
  const known = [acme, lumen].map((workspace) => ({ workspace, person }));
  const was = [{ workspace: acme, rights: 'read' }] as const;
  const to = [...was, { workspace: lumen, rights: 'read' }] as const;
  return { client, acme, lumen, person, asked: { connection, known, was, to, at: NOW } };
}

/** Omar, who lets clients in beside Dana. */
export const makeOmar = (): GrantPerson => makeGrantPerson({ email: makeEmail('omar'), name: 'Omar' });

/** Dana's place in this workspace, to read. */
export const dana = (workspace: string): CodePlace => makeCodePlace({ workspace, person: makeGrantPerson() });
