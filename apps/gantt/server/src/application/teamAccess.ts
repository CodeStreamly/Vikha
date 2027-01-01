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
import { workspaceMember, type Role, type RoleSpace, type WorkspaceMember } from '@vikha/domain';
import { isByAccountAlone, type SignInNow } from '../domain/accountAlone.ts';
import { mailboxOf } from '../domain/enteredNames.ts';
import { memberFor, rosterMembers, type Roster } from '../domain/members.ts';
import { roleChanged, type RoleMaking } from '../domain/changingRoles.ts';
import { RefusedError } from '../domain/recording.ts';
import { Rights, spaceOf, type PlanGround } from '../domain/rights.ts';
import { isRoleWord, wordOfMember, type RoleWord } from '../domain/rolesTold.ts';
import { changeMember } from '../domain/seatChanges.ts';
import type { Team } from '../domain/team.ts';
import { personOnChart } from '../domain/trackerMatch.ts';
import { roleIn, type Workspace } from '../domain/workspace.ts';
import { chartPersonOf } from './author.ts';
import type { ErrorReporter, MembersStore, RoleChange, RolesHeld, SeatsKept } from './ports.ts';
import type { PlanService } from './refresh.ts';

/**
 * What the team's access reads of the copy: the workspace held now, a name given back to it since, its team, and the
 * plan whose projects and people rights are of.
 */
interface HeldWorkspace {
  held(): Workspace | null;
  nameRead(): Promise<Workspace | null>;
  team(): Promise<Team>;
  parts(): { readonly plans: Pick<PlanService, 'ground'> };
}

/** The projects and people of a plan that could not be read: a role on every project is all that reaches any. */
const NO_GROUND: PlanGround = { projects: [], people: [] };

/** A workspace's id and address with everyone its access is read from. */
interface Held {
  readonly id: string;
  readonly address: string;
  readonly roster: Roster;
}

/** What the team's access has beside the workspace: the copy's sign-in as it stands at each call, and where failures are told. */
interface AccessWays {
  readonly signInNow?: (() => SignInNow) | undefined;
  readonly reporter?: ErrorReporter;
}

/** The team's access in the copy's workspace. */
export class TeamAccess {
  readonly #copy: HeldWorkspace;
  readonly #store: MembersStore;
  readonly #ways: AccessWays;

  /**
   * Over the copy's workspace, the members kept for it and the copy's ways; with no sign-in told, the names stay a way
   * in.
   */
  constructor(copy: HeldWorkspace, store: MembersStore, ways: AccessWays = {}) {
    this.#copy = copy;
    this.#store = store;
    this.#ways = ways;
  }

  /** Whether the workspace is entered by its owner's account alone now, so that no name opens it. */
  async isByAccountAlone(): Promise<boolean> {
    const [held, now] = [await this.#copy.nameRead(), this.#ways.signInNow?.()];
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
   * @security who may do what - only a colleague the team names is told of, never an email or who else is let in
   */
  async projectMakers(): Promise<string[]> {
    const settings = this.#copy.held()?.settings;
    if (settings === undefined) return [];
    const [team, members, space] = [await this.#copy.team(), await this.members(), await this.space()];
    const makers = members
      .map((member) => ({ ...member, person: personOnChart(settings, team, member.email) }))
      .filter((member) => new Rights(space, member).may('plan', 'create'));
    return team.members.map(({ id }) => id).filter((id) => makers.some(({ person }) => person === id));
  }

  /**
   * Keep the member's role, rights and state as the asker, by their email, set them, saying why; judged on the seats
   * as they stand when it is kept.
   *
   * @throws NotAllowedError when the asker may not make the change; RefusedError when the copy holds no workspace.
   */
  async change(by: string, member: WorkspaceMember, note: string): Promise<WorkspaceMember> {
    const held = await this.held();
    if (held === null) throw new RefusedError('The copy holds no workspace');
    const [space, author, email] = [await this.space(), by.toLowerCase(), member.email.toLowerCase()];
    const judge = ({ members, roles, hasComeIn }: SeatsKept): WorkspaceMember =>
      changeMember({ roster: { ...held.roster, kept: members }, space: { ...space, roles }, hasComeIn }, by, member);
    return this.#store.change(held.id, { email, by: author, note, judge });
  }

  /**
   * Keep a change of a role, judged on the roles and the seats as they stand when it is kept: the role after it.
   *
   * @throws what {@link roleChanged} throws, nothing kept; RefusedError when the copy holds no workspace.
   */
  async changeRole(making: RoleMaking, said: Pick<RoleChange, 'agent' | 'summary' | 'comment'>): Promise<Role> {
    const held = await this.held();
    if (held === null) throw new RefusedError('The copy holds no workspace');
    const space = await this.space();
    const judge = ({ members, roles }: RolesHeld): ReturnType<typeof roleChanged> =>
      roleChanged({ roster: { ...held.roster, kept: members }, space: { ...space, roles } }, making);
    const { by, asked } = making;
    return this.#store.roles.change(held.id, { ...said, by: by.toLowerCase(), action: asked.action, judge });
  }

  /** The roles the workspace keeps: the ready ones it changed, and its own; none in an empty copy. */
  async roles(): Promise<readonly Role[]> {
    const workspace = this.#copy.held();
    return workspace === null ? [] : this.#store.roles.kept(workspace.id);
  }

  /** The word the member's place is told by; the roles are read only for one whose role says it by its mark alone. */
  async wordOf(member: WorkspaceMember): Promise<RoleWord> {
    return wordOfMember(isRoleWord(member.role) ? [] : await this.roles(), member);
  }

  /**
   * What this member may do, their own records those of whom the chart names for the email (null: the copy's owner).
   *
   * @remarks
   * The owner has every right whatever the plan holds, so nothing is read for them.
   */
  async rightsOf(member: WorkspaceMember, email: string | null): Promise<Rights> {
    return this.#rightsOver(member, email, member.role === 'owner' ? null : await this.space());
  }

  /** The member's rights over this space; over none for the owner, who needs no plan. */
  async #rightsOver(member: WorkspaceMember, email: string | null, space: RoleSpace | null): Promise<Rights> {
    const person = chartPersonOf(this.#copy, await this.#copy.team(), email);
    return new Rights(space ?? spaceOf(NO_GROUND, []), { ...member, person });
  }

  /**
   * What the person signing in with this email may do in the workspace now; null for one who is not in it.
   *
   * @security a place that changes while the plan is pulled - the plan is waited for first, then the place is read
   */
  rightsNow(email: string): Promise<Rights | null> {
    return this.#rightsAs(email, () => this.memberOf(email));
  }

  /** The same of the person that let an agent in, by their email, whichever way the workspace is entered by since. */
  grantedRights(email: string): Promise<Rights | null> {
    return this.#rightsAs(email, () => this.grantedAs(email));
  }

  /**
   * The rights of the person with this email by the place read once the plan they are over has come; null without one.
   *
   * @remarks
   * The owner's need no plan, so nothing of it is waited for or read for them.
   */
  async #rightsAs(email: string, placed: () => Promise<WorkspaceMember | null>): Promise<Rights | null> {
    const settings = this.#copy.held()?.settings;
    if (settings === undefined) return null;
    const space = roleIn(settings, email) === 'owner' ? null : await this.space();
    const member = await placed();
    return member?.state === 'active' ? this.#rightsOver(member, email, space) : null;
  }

  /** The rights of a request that names nobody on a copy without sign-in: its owner's. */
  ownersRights(): Promise<Rights> {
    return this.rightsOf(workspaceMember({ email: '', person: null, role: 'owner' }), null);
  }

  /**
   * What the workspace's rights are read from: the roles it keeps, the plan's projects and people.
   *
   * @remarks
   * A plan that cannot be read leaves no project to have a role on, and the settings that mend it open to whoever has
   * them; why it could not be is reported. The roles are read once the plan has come, which may wait for a pull.
   */
  async space(): Promise<RoleSpace> {
    const ground = await this.#copy
      .parts()
      .plans.ground()
      .catch((error: unknown) => {
        this.#ways.reporter?.report(error, { action: 'read the plan the rights are of' });
        return NO_GROUND;
      });
    return spaceOf(ground, await this.roles());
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
