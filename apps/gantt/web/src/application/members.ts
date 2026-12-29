// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * «Team and access»: the workspace's members as GanttApp shows them, and a change it reports sent to the server.
 *
 * @remarks
 * The server keeps a member by their email; GanttApp knows a member by their place on the team (`person`), and one with
 * no card on it by that email. The keeper remembers the last list the server gave, so a change GanttApp reports is sent
 * for the right email.
 */
import type { AccessRole, MemberAccess, MemberChange, WorkspaceMember } from '../../../design-system/index.d.ts';
import { orReported } from './fallback.ts';
import { NoAccessError } from './noAccess.ts';
import type { ErrorReporter } from './ports.ts';
import { accessKept, type RolesReading } from './rolesKept.ts';
import type { SignedInPerson } from './session.ts';
import type { MembersStore, TeamListed, TeamMember as ServerMember, TeamRights } from './teamPorts.ts';

/** The words a person's place in a workspace goes by. */
export const ROLE_WORDS: readonly AccessRole[] = ['owner', 'manager', 'member', 'finance', 'client'];

/** The areas and projects changed by hand, as GanttApp holds them. */
function accessShown({ areas, projects }: ServerMember['access']): MemberAccess {
  return {
    ...(areas === undefined ? {} : { areas: { ...areas } }),
    ...(projects === undefined ? {} : { projects: projects === 'all' ? 'all' : [...projects] }),
  };
}

/** Who is looking: their address (null: entered by name) and who the page knows them as on the plan (null: nobody). */
type Looking = Pick<SignedInPerson, 'email' | 'member'>;

/**
 * Rights as GanttApp shows them: under a place on the team, or under an email while there is none.
 *
 * @remarks
 * By the roles they were given; from a server that tells none, by the word of their role and what was set by hand.
 */
export function shownAs({ email, member }: Looking, { role, access, state, given }: TeamRights): WorkspaceMember {
  const named = { person: member, ...(member === null && email !== null ? { email } : {}) };
  if (given === undefined) {
    const word = ROLE_WORDS.find((known) => known === role) ?? 'member';
    return { ...named, role: word, access: accessShown(access), state };
  }
  const { word, ...roles } = given;
  return { ...named, role: word, ...roles, state };
}

/** A member as GanttApp shows them. */
function shown({ person, email, ...rights }: ServerMember): WorkspaceMember {
  return shownAs({ member: person, email }, rights);
}

/** The person's own row as GanttApp is handed it, whether or not they may see the others'; null for one with no rights. */
export function ownRow({ rights, ...looking }: Looking & Pick<SignedInPerson, 'rights'>): WorkspaceMember | null {
  return rights === null ? null : shownAs(looking, rights);
}

/**
 * The members as this person's GanttApp is to list them: their own row under who the page knows them as, so it is told
 * from the others'.
 *
 * @remarks
 * The team may have them as somebody else: with no card, with a card made since the page opened, or as the tracker's
 * person they said they are, whose own row then leaves the list.
 */
function seenBy(looking: Looking | null, kept: readonly ServerMember[]): readonly ServerMember[] {
  const own = kept.find((one) => one.email === looking?.email?.toLowerCase());
  if (looking === null || own === undefined || own.person === looking.member) return kept;
  const { member } = looking;
  return kept
    .filter((one) => one.person === null || one.person !== member)
    .map((one) => (one === own ? { ...own, person: member } : one));
}

/** The record of the member a change is of: by their place on the team, or by their email while they have none. */
function recordIn(listed: readonly ServerMember[], { person, email }: WorkspaceMember): ServerMember | undefined {
  return listed.find((one) => (person === null ? one.email === email?.toLowerCase() : one.person === person));
}

/** Whoever looks, with the roles their session told them of. */
type Reader = Looking & Pick<SignedInPerson, 'roles'>;

/** The workspace's members, read and changed: the last list the server gave is remembered, with the roles told in it. */
export class MembersKeeper {
  readonly #store: MembersStore;
  readonly #roles: RolesReading;
  readonly #looking: Looking | null;
  #kept: readonly ServerMember[] = [];

  /**
   * A keeper over the store, reading a form's roles by `roles`, for this person looking; null when nobody is known,
   * who is shown the list as it is.
   *
   * @remarks
   * The roles their session told stand until a list tells them.
   */
  constructor(store: MembersStore, roles: RolesReading, looking: Reader | null = null) {
    this.#store = store;
    this.#roles = roles;
    this.#looking = looking;
    if (looking?.roles !== undefined) roles.held.keep(looking.roles);
  }

  /** The workspace's roles as last told; null from a server that keeps none. */
  roles(): ReturnType<RolesReading['held']['now']> {
    return this.#roles.held.now();
  }

  /** The members as GanttApp shows them; rejects when the server cannot give them. */
  async read(): Promise<WorkspaceMember[]> {
    return (await this.again())();
  }

  /** Read the members again; what is returned takes them up and answers them as GanttApp shows them. */
  async again(): Promise<() => WorkspaceMember[]> {
    const listed = await this.#store.list();
    return () => {
      this.#take(listed);
      return seenBy(this.#looking, listed.members).map(shown);
    };
  }

  /**
   * Send the member's access as GanttApp changed it, its comment (else its summary) as why; resolves with the one kept.
   *
   * @remarks
   * The answer is of the row the change was made on, even when the person's card came or went meanwhile: GanttApp puts
   * it in that row's place, and would add a second one for another. Rejects when the server no longer lists them, and
   * with nothing sent when it has no way to keep the access chosen (`rolesKept.ts`).
   */
  async save(member: WorkspaceMember, change: MemberChange): Promise<WorkspaceMember> {
    const before = recordIn(this.#kept, member) ?? (await this.#recordNow(member));
    const { email, person, role, access } = before;
    const given = accessKept(member, { kept: { role, access }, shown: shown(before) }, this.#roles);
    const sent = { email, person, ...given, state: member.state };
    this.#take(await this.#store.save(sent, change.comment === '' ? change.summary : change.comment));
    const after = this.#kept.find((one) => one.email === sent.email);
    if (after === undefined) throw new Error(`The server no longer lists ${member.person ?? sent.email}`);
    return shown({ ...after, person: member.person });
  }

  /** Remember the list, and the roles told with it. */
  #take({ members, roles }: TeamListed): void {
    this.#kept = members;
    if (roles !== undefined) this.#roles.held.keep(roles);
  }

  /** The server's record now of one the last list has not: GanttApp lists a person it just invited, the keeper does not. */
  async #recordNow(member: WorkspaceMember): Promise<ServerMember> {
    const now = recordIn((await this.#store.list()).members, member);
    if (now === undefined) {
      throw new Error(`${member.person ?? member.email ?? 'A member'} is not in the workspace’s list`);
    }
    return now;
  }
}

/**
 * The members to draw «Team and access» with; null when the server tells them to this person no more, and once any other
 * failure to read them is reported.
 */
export function openMembers(keeper: MembersKeeper, reporter: ErrorReporter): Promise<WorkspaceMember[] | null> {
  const read = async (): Promise<WorkspaceMember[] | null> => {
    try {
      return await keeper.read();
    } catch (error: unknown) {
      if (error instanceof NoAccessError) return null;
      throw error;
    }
  };
  return orReported(read, reporter, { action: 'read the workspace’s members' });
}
