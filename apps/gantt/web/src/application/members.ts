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
import type { MemberRights, WorkspaceMember as ServerMember } from '@vikha/domain';
import type { MemberAccess, MemberChange, WorkspaceMember } from '../../../design-system/index.d.ts';
import { orReported } from './fallback.ts';
import type { ErrorReporter, MembersStore } from './ports.ts';
import { accessKept, type RolesReading } from './rolesKept.ts';
import type { SignedInPerson } from './session.ts';

/** The areas and projects changed by hand, as GanttApp holds them. */
function accessShown({ areas, projects }: ServerMember['access']): MemberAccess {
  return {
    ...(areas === undefined ? {} : { areas: { ...areas } }),
    ...(projects === undefined ? {} : { projects: projects === 'all' ? 'all' : [...projects] }),
  };
}

/** Who is looking: their address (null: entered by name) and who the page knows them as on the plan (null: nobody). */
type Looking = Pick<SignedInPerson, 'email' | 'member'>;

/** Rights as GanttApp shows them: under a place on the team, or under an email while there is none. */
export function shownAs({ email, member }: Looking, { role, access, state }: MemberRights): WorkspaceMember {
  const named = member === null && email !== null ? { email } : {};
  return { person: member, ...named, role, access: accessShown(access), state };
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

/** The workspace's members, read and changed, the last list the server gave remembered. */
export class MembersKeeper {
  readonly #store: MembersStore;
  readonly #roles: RolesReading;
  readonly #looking: Looking | null;
  #kept: readonly ServerMember[] = [];

  /**
   * A keeper over the store, reading a form's roles by `roles`, for this person looking; null when nobody is known,
   * who is shown the list as it is.
   */
  constructor(store: MembersStore, roles: RolesReading, looking: Looking | null = null) {
    this.#store = store;
    this.#roles = roles;
    this.#looking = looking;
  }

  /** The members as GanttApp shows them; rejects when the server cannot give them. */
  async read(): Promise<WorkspaceMember[]> {
    return (await this.again())();
  }

  /** Read the members again; what is returned takes them up and answers them as GanttApp shows them. */
  async again(): Promise<() => WorkspaceMember[]> {
    const kept = await this.#store.list();
    return () => {
      this.#kept = kept;
      return seenBy(this.#looking, kept).map(shown);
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
    const given = accessKept(member, shown(before), this.#roles);
    const sent: ServerMember = { ...before, ...given, state: member.state };
    this.#kept = await this.#store.save(sent, change.comment === '' ? change.summary : change.comment);
    const after = this.#kept.find((one) => one.email === sent.email);
    if (after === undefined) throw new Error(`The server no longer lists ${member.person ?? sent.email}`);
    return shown({ ...after, person: member.person });
  }

  /** The server's record now of one the last list has not: GanttApp lists a person it just invited, the keeper does not. */
  async #recordNow(member: WorkspaceMember): Promise<ServerMember> {
    const now = recordIn(await this.#store.list(), member);
    if (now === undefined) {
      throw new Error(`${member.person ?? member.email ?? 'A member'} is not in the workspace’s list`);
    }
    return now;
  }
}

/** The members to draw «Team and access» with, or null once a failure to read them is reported. */
export function openMembers(keeper: MembersKeeper, reporter: ErrorReporter): Promise<WorkspaceMember[] | null> {
  return orReported(() => keeper.read(), reporter, { action: 'read the workspace’s members' });
}
