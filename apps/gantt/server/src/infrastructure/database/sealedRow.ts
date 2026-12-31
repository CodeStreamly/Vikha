// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** A workspace's row read and written: its settings validated, its tokens opened and sealed with the copy's key. */
import { sql, type RawBuilder } from 'kysely';
import type { KeptWorkspace } from '../../application/workspacePorts.ts';
import type { Workspace, WorkspaceSecrets } from '../../domain/workspace.ts';
import type { Sealer } from '../sealing.ts';
import { isNone, NO_SECRETS, SECRETS, SETTINGS } from './keptWorkspace.ts';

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

/** A row as read. */
interface Row extends Pick<Workspace, 'id' | 'name' | 'address'> {
  readonly settings: unknown;
  readonly secrets: string | null;
}

/** The tokens sealed; null when none is set. */
export function sealedIn(sealer: Sealer, secrets: WorkspaceSecrets): string | null {
  return isNone(secrets) ? null : sealer.seal(JSON.stringify(secrets));
}

/**
 * The tokens, opened.
 *
 * @throws Error naming the key file when the tokens were sealed with another key; the cause is the sealer's refusal.
 */
function openedBy(sealer: Sealer, sealed: string): string {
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
