// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** A workspace's row read and written: its settings validated, its tokens opened and sealed with the copy's key. */
import { sql, type RawBuilder } from 'kysely';
import type { KeptWorkspace } from '../../application/workspacePorts.ts';
import type { OwnedWorkspace } from '../../domain/ownerAddresses.ts';
import type { Workspace, WorkspaceSecrets } from '../../domain/workspace.ts';
import type { Sealer } from '../sealing.ts';
import { isNone, NO_SECRETS, SECRETS, secretsText, SETTINGS } from './keptWorkspace.ts';
import type { Db } from './queries.ts';

/** The columns a workspace is read from. */
export const WORKSPACE_COLUMNS = [
  'workspaces.id',
  'workspaces.name',
  'workspaces.address',
  'workspaces.settings',
  'workspaces.secrets',
] as const;

/**
 * Which keeping of the workspace the row is at: the moment it was last written, as text; empty for one written only once.
 *
 * @remarks
 * As text, since a moment has microseconds and JavaScript's date has none. Two servers may write out of the order they
 * began in, so a keeping is only ever told apart from another.
 */
export const KEEPING: RawBuilder<string> = sql<string>`coalesce(workspaces.updated_at::text, '')`;

/** The addresses a workspace's owner is one by, each alone among its settings; null where there is none. */
const OWNER_COLUMNS = [
  sql<string | null>`workspaces.settings->>'owner'`.as('owner'),
  sql<string | null>`workspaces.settings->>'ownerAccount'`.as('ownerAccount'),
  sql<string | null>`workspaces.settings->>'ownerName'`.as('ownerName'),
] as const;

/** What the workspace with this id is called and whose it is, with nothing else of its row read; null when there is none. */
export async function ownedIn(db: Db, id: string): Promise<OwnedWorkspace | null> {
  const named = db.selectFrom('workspaces').select(['id', 'name', ...OWNER_COLUMNS]);
  const row = await named.where('id', '=', id).executeTakeFirst();
  if (row === undefined) return null;
  const { owner, ownerAccount, ownerName } = row;
  const settings = { owner, ownerAccount: ownerAccount ?? undefined, ownerName: ownerName ?? undefined };
  return { id: row.id, name: row.name, settings };
}

/** A row as read. */
interface Row extends Pick<Workspace, 'id' | 'name' | 'address'> {
  readonly settings: unknown;
  readonly secrets: string | null;
}

/** The tokens sealed; null when none is set. */
export function sealedIn(sealer: Sealer, secrets: WorkspaceSecrets): string | null {
  return isNone(secrets) ? null : sealer.seal(secretsText(secrets));
}

/**
 * The tokens, opened.
 *
 * @throws Error naming the key file when the tokens were sealed with another key; the cause is the sealer's refusal.
 */
export function openedBy(sealer: Sealer, sealed: string): string {
  try {
    return sealer.open(sealed);
  } catch (error: unknown) {
    throw new Error(
      "the workspace's tokens were sealed with another key: put back the copy's key (VIKHA_KEY, or the file at VIKHA_KEY_FILE) it was made with",
      { cause: error },
    );
  }
}

/** The workspace a row holds, its settings validated and its tokens opened. */
export function workspaceIn(sealer: Sealer, row: Row): Workspace {
  const secrets = row.secrets === null ? NO_SECRETS : SECRETS.parse(JSON.parse(openedBy(sealer, row.secrets)));
  return { id: row.id, name: row.name, address: row.address, settings: SETTINGS.parse(row.settings), secrets };
}

/** The same with the keeping the row is at. */
export function keptIn(sealer: Sealer, { keeping, ...row }: Row & { readonly keeping: string }): KeptWorkspace {
  return { workspace: workspaceIn(sealer, row), keeping };
}
