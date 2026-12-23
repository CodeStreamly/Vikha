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
import type { WorkspaceMember as ServerMember } from '@vikha/domain';
import type { MemberAccess, MemberChange, WorkspaceMember } from '../../../design-system/index.d.ts';
import { orReported } from './fallback.ts';
import type { ErrorReporter, MembersStore } from './ports.ts';
import type { SignedInPerson } from './session.ts';

/** The areas and projects changed by hand, as GanttApp holds them. */
function accessShown({ areas, projects }: ServerMember['access']): MemberAccess {
  return {
    ...(areas === undefined ? {} : { areas: { ...areas } }),
    ...(projects === undefined ? {} : { projects: projects === 'all' ? 'all' : [...projects] }),
  };
}

/** A member as GanttApp shows them: by their place on the team, or by their email while they have none. */
function shown({ person, email, role, access, state }: ServerMember): WorkspaceMember {
  return { person, ...(person === null ? { email } : {}), role, access: accessShown(access), state };
}

/** Who is looking: their address (null: entered by name) and who the page knows them as on the plan (null: nobody). */
type Looking = Pick<SignedInPerson, 'email' | 'member'>;

/**
 * The members as this person's GanttApp is to have them, so it finds their own rights and nobody else's.
 *
 * @remarks
 * GanttApp finds the person looking by who the page knows them as, and takes the first member off the team for one it
 * knows as nobody. So where the team does not have them as that person (no card, a card made since the page opened, a
 * tracker person they said they are), their own row comes first under it, in place of any other row of that person; and
 * for somebody known as nobody whose row is not listed, those off the team are left out.
 */
function seenBy(looking: Looking | null, kept: readonly ServerMember[]): readonly ServerMember[] {
  if (looking === null) return kept;
  const { email, member } = looking;
  const own = kept.find((one) => one.email === email?.toLowerCase());
  if (own === undefined) return member === null ? kept.filter(({ person }) => person !== null) : kept;
  if (member !== null && own.person === member) return kept;
  const others = kept.filter((one) => one !== own && (one.person === null || one.person !== member));
  return [{ ...own, person: member }, ...others];
}

/** The server's record of the member a change is of: by their place on the team, or by their email while they have none. */
function keptOf(kept: readonly ServerMember[], { person, email }: WorkspaceMember): ServerMember {
  const before = kept.find((one) => (person === null ? one.email === email?.toLowerCase() : one.person === person));
  if (before === undefined) throw new Error(`${person ?? email ?? 'A member'} is not in the workspace’s list`);
  return before;
}

/** The workspace's members, read and changed, the last list the server gave remembered. */
export class MembersKeeper {
  readonly #store: MembersStore;
  readonly #looking: Looking | null;
  #kept: readonly ServerMember[] = [];

  /** A keeper over the store, for this person looking; null when nobody is known, who is shown the list as it is. */
  constructor(store: MembersStore, looking: Looking | null = null) {
    this.#store = store;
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
   * it in that row's place, and would add a second one for another. Rejects when the server no longer lists them.
   */
  async save(member: WorkspaceMember, change: MemberChange): Promise<WorkspaceMember> {
    const before = keptOf(this.#kept, member);
    const sent: ServerMember = { ...before, role: member.role, access: member.access ?? {}, state: member.state };
    this.#kept = await this.#store.save(sent, change.comment === '' ? change.summary : change.comment);
    const after = this.#kept.find((one) => one.email === sent.email);
    if (after === undefined) throw new Error(`The server no longer lists ${member.person ?? sent.email}`);
    return shown({ ...after, person: member.person });
  }
}

/** The members to draw «Team and access» with, or null once a failure to read them is reported. */
export function openMembers(keeper: MembersKeeper, reporter: ErrorReporter): Promise<WorkspaceMember[] | null> {
  return orReported(() => keeper.read(), reporter, { action: 'read the workspace’s members' });
}
