// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The team's access: who a person is in the copy's workspace, everyone «Team and access» lists, and a change to
 * someone's role, rights or state.
 *
 * @remarks
 * The owner comes from the workspace's settings, the team from its team, and the people whose access was set from
 * the members' store; the rules are `domain/members.ts`. While the workspace is entered by its owner's account alone
 * (`domain/accountAlone.ts`), nobody known by a name is in it: their rows stay, and hold again once the names do.
 */
import { mayAddProjects, type WorkspaceMember } from '@vikha/domain';
import { isByAccountAlone, type SignInNow } from '../domain/accountAlone.ts';
import { mailboxOf } from '../domain/enteredNames.ts';
import { changeMember, memberFor, rosterMembers, type Roster } from '../domain/members.ts';
import { RefusedError } from '../domain/recording.ts';
import type { Team } from '../domain/team.ts';
import { personOnChart } from '../domain/trackerMatch.ts';
import type { Workspace } from '../domain/workspace.ts';
import type { MembersStore } from './ports.ts';

/** What the team's access reads of the copy: the workspace held now, a name given back to it since, and its team. */
interface HeldWorkspace {
  held(): Workspace | null;
  nameRead(): Promise<Workspace | null>;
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
  readonly #signInNow: (() => SignInNow) | undefined;

  /**
   * Over the copy's workspace, the members kept for it and the copy's sign-in as it stands at each call; with none told,
   * the names stay a way in.
   */
  constructor(copy: HeldWorkspace, store: MembersStore, signInNow?: () => SignInNow) {
    this.#copy = copy;
    this.#store = store;
    this.#signInNow = signInNow;
  }

  /** Whether the workspace is entered by its owner's account alone now, so that no name opens it. */
  async isByAccountAlone(): Promise<boolean> {
    const [held, now] = [await this.#copy.nameRead(), this.#signInNow?.()];
    return held !== null && now !== undefined && isByAccountAlone(held.settings, now);
  }

  /**
   * Who the person signing in with this email is in the workspace; null in an empty copy, for a stranger, or for a
   * name while the workspace is entered by its owner's account alone.
   */
  async memberOf(email: string): Promise<WorkspaceMember | null> {
    const isOut = mailboxOf(email) === null && (await this.isByAccountAlone());
    return isOut ? null : this.grantedAs(email);
  }

  /**
   * Who the person that let an agent in, by their email, is in the workspace now, whichever way it is entered by since;
   * null in an empty copy or for a stranger.
   */
  async grantedAs(email: string): Promise<WorkspaceMember | null> {
    const held = await this.held();
    return held === null ? null : memberFor(held.roster, email);
  }

  /** Everyone «Team and access» lists; nobody in an empty copy. */
  async members(): Promise<WorkspaceMember[]> {
    const held = await this.held();
    return held === null ? [] : rosterMembers(held.roster);
  }

  /**
   * The people of the team who make projects, each by their id on the plan; nobody in an empty copy.
   *
   * @security who holds a role - only a colleague the team names is told of, never an email or who else is let in
   */
  async projectMakers(): Promise<string[]> {
    const settings = this.#copy.held()?.settings;
    if (settings === undefined) return [];
    const [team, members] = [await this.#copy.team(), await this.members()];
    const makers = members.filter(mayAddProjects).map(({ email }) => personOnChart(settings, team, email));
    return team.members.map(({ id }) => id).filter((id) => makers.includes(id));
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
    const { owner = null, ownerAccount, ownerName } = settings;
    return { id, address, roster: { owner, ownerAccount, ownerName, team, kept } };
  }
}
