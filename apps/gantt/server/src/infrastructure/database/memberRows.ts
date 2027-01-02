// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The rows of a workspace's members, read into the shared rules' words.
 *
 * @security every exception read - a word that is not known is left out, never read as one that is, and a kind whose row
 * is not understood is closed, since the exception stands in place of what the role opens
 */
import {
  AREAS_BY_HAND,
  ROLE_KINDS,
  workspaceMember,
  type RoleRow,
  type RoleRows,
  type WorkspaceMember,
} from '@vikha/domain';
import { sql, type Kysely } from 'kysely';
import { z } from 'zod';
import type { SeatsKept } from '../../application/ports.ts';
import { rowsKnown } from './roleRows.ts';
import type { Database } from './schema.ts';

/** The projects something is given on, as kept. */
const PROJECTS = z.union([z.literal('all'), z.array(z.string())]);

/** A level of an area. */
const LEVEL = z.enum(['none', 'view', 'edit']);

/** What was set by hand, as kept; what an exception opens still as it was kept. */
const ACCESS = z
  .object({
    areas: z.partialRecord(z.enum(AREAS_BY_HAND), LEVEL).optional(),
    projects: PROJECTS.optional(),
    except: z.array(z.strictObject({ projects: PROJECTS, can: z.record(z.string(), z.unknown()) })).optional(),
  })
  .strict();

/** A row as read. */
export const MEMBER_ROW = z.object({
  email: z.string(),
  person: z.string().nullable(),
  role: z.string(),
  access: ACCESS,
  state: z.enum(['invited', 'active', 'left']),
});

/** The row of a kind that opens nothing. */
const CLOSED: RoleRow = { do: [], whose: 'own' };

/** The rows of an exception: a kind there is whose row is not understood is closed, a kind there is not is left out. */
function exceptionRows(can: Readonly<Record<string, unknown>>): RoleRows {
  const named = ROLE_KINDS.filter(({ id }) => can[id] !== undefined);
  return { ...Object.fromEntries(named.map(({ id }) => [id, CLOSED])), ...rowsKnown(can).can };
}

/** A row as a member; what an exception opens and is not known is left out. */
export function memberOf(row: unknown): WorkspaceMember {
  const { access, ...member } = MEMBER_ROW.parse(row);
  const { except, ...set } = access;
  const known = except?.map(({ projects, can }) => ({ projects, can: exceptionRows(can) }));
  return workspaceMember({ ...member, access: known === undefined ? set : { ...set, except: known } });
}

/** The rows of the workspace's members, by email, each as kept and whether its person ever came in. */
export async function rowsOf(
  db: Kysely<Database>,
  workspace: string,
): Promise<[SeatsKept['members'][number], boolean][]> {
  const rows = await db
    .selectFrom('workspace_members')
    .select(['email', 'person', 'role', 'access', 'state'])
    .select(sql<boolean>`joined_at IS NOT NULL OR invited_at IS NULL`.as('came'))
    .where('workspace_id', '=', workspace)
    .orderBy('email')
    .execute();
  return rows.map(({ came, ...row }) => [memberOf(row), came]);
}
