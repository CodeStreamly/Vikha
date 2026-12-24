// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The team's access: who a person is in the copy's workspace, everyone «Team and access» lists, and a change to
 * someone's role, rights or state.
 *
 * @remarks
 * The owner comes from the workspace's settings, the team from its team, and the people whose access was set from
 * the members' store; the rules are `domain/members.ts`.
 */
import type { WorkspaceMember } from '@vikha/domain';
import { changeMember, memberFor, rosterMembers, type Roster } from '../domain/members.ts';
import { RefusedError } from '../domain/recording.ts';
import type { Team } from '../domain/team.ts';
import type { Workspace } from '../domain/workspace.ts';
import type { MembersStore } from './ports.ts';

/** What the team's access reads of the copy: the workspace held now and its team. */
interface HeldWorkspace {
  held(): Workspace | null;
  team(): Promise<Team>;
}

/** A workspace's id and address with everyone its access is read from. */
interface Held {
  readonly id: string;
  readonly address: string;
  readonly roster: Roster;
}

/** The team's access in the copy's workspace. */
export class TeamAccess {
  readonly #copy: HeldWorkspace;
  readonly #store: MembersStore;

  /** Over the copy's workspace and the members kept for it. */
  constructor(copy: HeldWorkspace, store: MembersStore) {
    this.#copy = copy;
    this.#store = store;
  }

  /** Who the person signing in with this email is in the workspace; null in an empty copy or for a stranger. */
  async memberOf(email: string): Promise<WorkspaceMember | null> {
    const held = await this.held();
    return held === null ? null : memberFor(held.roster, email);
  }

  /** Everyone «Team and access» lists; nobody in an empty copy. */
  async members(): Promise<WorkspaceMember[]> {
    const held = await this.held();
    return held === null ? [] : rosterMembers(held.roster);
  }

  /**
   * Keep the member's role, rights and state as the asker, by their email, set them, saying why.
   *
   * @throws NotAllowedError when the asker may not make the change; RefusedError when the copy holds no workspace.
   */
  async change(by: string, member: WorkspaceMember, note: string): Promise<WorkspaceMember> {
    const held = await this.held();
    if (held === null) throw new RefusedError('The copy holds no workspace');
    const kept = changeMember(held.roster, by, member);
    await this.#store.keep(held.id, { member: kept, by: by.toLowerCase(), note });
    return kept;
  }

  /** The workspace held now with its owner, team and kept members; null in an empty copy. */
  async held(): Promise<Held | null> {
    const workspace = this.#copy.held();
    if (workspace === null) return null;
    const [team, kept] = [await this.#copy.team(), await this.#store.kept(workspace.id)];
    const { id, address, settings } = workspace;
    const { owner = null, ownerAccount } = settings;
    return { id, address, roster: { owner, ownerAccount, team, kept } };
  }
}
