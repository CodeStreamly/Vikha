// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The roles a workspace keeps, out of their rows, read into the shared rules' words.
 *
 * @remarks
 * What this version does not know (a kind, an act, a reach) opens nothing and is told, so a row a newer version wrote
 * never stops the workspace.
 *
 * @security every role read - a word that is not known is left out, never read as one that is
 */
import {
  ROLE_KINDS,
  roleSettled,
  type Role,
  type RoleAct,
  type RoleKind,
  type RoleRow,
  type RoleRows,
} from '@vikha/domain';
import { z } from 'zod';
import type { RolesHeld } from '../../application/ports.ts';

/** A row as read, what it opens still as it was kept. */
const ROLE_ROW = z.object({
  key: z.string(),
  name: z.string().nullable(),
  can: z.record(z.string(), z.unknown()),
  is_client: z.boolean(),
  made_from: z.string().nullable(),
});

/** The acts there are. */
const ACT = z.enum(['see', 'create', 'change', 'delete', 'decide'] satisfies readonly RoleAct[]);

/** What is kept of one kind, its acts still as they were kept. */
const OPENED = z.object({ do: z.array(z.string()), whose: z.enum(['all', 'projects', 'people', 'own']) });

/** A role read, as a change of one is judged on it, and the words of it that are not known, each as `kind` or `kind.act`. */
export interface RoleRead {
  readonly role: RolesHeld['roles'][number];
  readonly unknown: readonly string[];
}

/** What is known of one kind the role holds: its row, none for a kind or a reach there is not; and what is not. */
function rowRead(kind: string, kept: unknown): { readonly row: RoleRow | null; readonly unknown: readonly string[] } {
  const opened = OPENED.safeParse(kept);
  if (!opened.success || !ROLE_KINDS.some(({ id }) => id === kind)) return { row: null, unknown: [kind] };
  const { do: acts, whose } = opened.data;
  const known = acts.flatMap((act) => ACT.safeParse(act).data ?? []);
  const unknown = acts.filter((act) => !ACT.safeParse(act).success).map((act) => `${kind}.${act}`);
  return { row: { do: known, whose }, unknown };
}

/** What is known of the rows ticked, by kind, and the words of them that are not. */
export function rowsKnown(
  can: Readonly<Record<string, unknown>>,
): Pick<RoleRead, 'unknown'> & { readonly can: RoleRows } {
  const kinds = Object.entries(can).map(([kind, kept]) => ({ kind, ...rowRead(kind, kept) }));
  const held = kinds.flatMap(({ kind, row }) => (row === null ? [] : [[kind, row] as const]));
  const opens: Partial<Record<RoleKind, RoleRow>> = Object.fromEntries(held);
  return { can: opens, unknown: kinds.flatMap(({ unknown }) => unknown) };
}

/** The roles of a workspace out of their rows, with what of each is not known; the mark of a client is the row's. */
export function rolesRead(rows: readonly unknown[]): RoleRead[] {
  const parsed = rows.map((row) => ROLE_ROW.parse(row));
  const read = parsed.map(({ key, name, can, is_client: isClient, made_from: from }) => {
    const { can: opens, unknown } = rowsKnown(can);
    const source = from === null ? {} : { from };
    const role: Role = { id: key, name, can: opens, ...source, ...(isClient ? { client: true } : {}) };
    return { role, unknown };
  });
  const kept = read.map(({ role }) => role);
  return read.map(({ role, unknown }) => ({ role: roleSettled(kept, role), unknown }));
}
