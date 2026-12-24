// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The names and photos people chose in a workspace, in the database: one row a person, the photo in it. */
import { createHash } from 'node:crypto';
import { sql, type Selectable } from 'kysely';
import type { KeptChange, ProfilesStore } from '../../application/profilePorts.ts';
import type { KeptPicture, Picture, Profile } from '../../domain/profile.ts';
import { changing } from './changes.ts';
import type { ProfilesTable } from './decisionTables.ts';
import { withinWorkspace, WorkspaceStore } from './queries.ts';

/** How much of a photo's SHA-256 its version is, in hex digits. */
const VERSION_LENGTH = 16;

/** The columns of a photo. */
type PictureColumns = Pick<
  Selectable<ProfilesTable>,
  'picture_choice' | 'picture' | 'picture_type' | 'picture_version'
>;

/** The columns of the photo put in, or of none of their own. */
function pictureColumns(picture: Picture | 'none' | 'account'): PictureColumns {
  if (typeof picture === 'string') {
    return { picture_choice: picture, picture: null, picture_type: null, picture_version: null };
  }
  const bytes = Buffer.from(picture.bytes);
  const version = createHash('sha256').update(bytes).digest('hex').slice(0, VERSION_LENGTH);
  return { picture_choice: 'own', picture: bytes, picture_type: picture.type, picture_version: version };
}

/** What a person chose, as the row says it. */
function profileOf(
  row: Pick<Selectable<ProfilesTable>, 'email' | 'name' | 'picture_choice' | 'picture_version' | 'account_picture'>,
): Profile {
  const { email, name, picture_choice: choice, picture_version: version, account_picture: account } = row;
  if (choice !== 'own') return { email, name, picture: choice, account };
  return { email, name, picture: version === null ? 'account' : { version }, account };
}

/** The columns a change sets. */
function changedColumns({ name, picture, account }: KeptChange): Partial<Selectable<ProfilesTable>> {
  return {
    ...(name === undefined ? {} : { name }),
    ...(picture === undefined ? {} : pictureColumns(picture)),
    ...(account === undefined ? {} : { account_picture: account }),
  };
}

/** The profiles of one workspace. */
export class DbProfiles extends WorkspaceStore implements ProfilesStore {
  /** What everybody chose, a photo by its version alone. */
  async all(): Promise<Profile[]> {
    const rows = await this.db
      .selectFrom('profiles')
      .select(['email', 'name', 'picture_choice', 'picture_version', 'account_picture'])
      .where('workspace_id', '=', this.scope)
      .orderBy('email')
      .execute();
    return rows.map(profileOf);
  }

  /** The photo this person put in; null when they show none of their own. */
  async picture(email: string): Promise<KeptPicture | null> {
    const row = await this.db
      .selectFrom('profiles')
      .select(['picture', 'picture_type', 'picture_version'])
      .where('workspace_id', '=', this.scope)
      .where('email', '=', email)
      .executeTakeFirst();
    const { picture: bytes = null, picture_type: type = null, picture_version: version = null } = row ?? {};
    return bytes === null || type === null || version === null ? null : { bytes, type, version };
  }

  /**
   * Keep the change in place of what it changes, telling whoever follows the workspace.
   *
   * @throws RefusedError in a copy that holds no workspace.
   */
  async keep(email: string, change: KeptChange): Promise<void> {
    const changed = changedColumns(change);
    const row = { workspace_id: this.scope, email, ...changed };
    await withinWorkspace(
      changing(this.in(), (trx) =>
        trx
          .insertInto('profiles')
          .values(row)
          .onConflict((on) =>
            on.constraint('profiles_pkey').doUpdateSet({ ...changed, updated_at: sql<string>`now()` }),
          )
          .execute(),
      ),
    );
  }
}
