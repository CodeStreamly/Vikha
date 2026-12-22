// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * «Team and access»: the workspace's members as GanttApp shows them, and a change it reports sent to the server.
 *
 * @remarks
 * The server keeps a member by their email; GanttApp knows a member by their place on the team (`person`). The keeper
 * remembers the last list the server gave, so a change GanttApp reports is sent for the right email. A member with no
 * place on the team (invited, not on it yet) is not shown.
 *
 * @knownIssue design - GanttApp's WorkspaceMember names a person of the team only, so someone invited before they are
 * on the team is not listed, and an owner off the team is offered no «Team and access»; the design's answer (WorkspaceMember `email`, `person` null) is built next (#267)
 */
import type { WorkspaceMember as ServerMember } from '@vikha/domain';
import type { MemberAccess, MemberChange, WorkspaceMember } from '../../../design-system/index.d.ts';
import { orReported } from './fallback.ts';
import type { ErrorReporter, MembersStore } from './ports.ts';

/** The areas and projects changed by hand, as GanttApp holds them. */
function accessShown({ areas, projects }: ServerMember['access']): MemberAccess {
  return {
    ...(areas === undefined ? {} : { areas: { ...areas } }),
    ...(projects === undefined ? {} : { projects: projects === 'all' ? 'all' : [...projects] }),
  };
}

/** A member as GanttApp shows them; null for one with no place on the team. */
function shown(member: ServerMember): WorkspaceMember | null {
  if (member.person === null) return null;
  return { person: member.person, role: member.role, access: accessShown(member.access), state: member.state };
}

/**
 * The team person a change names and the server's record of them; a member with no place on the team is never
 * listed, so one is refused by their address, never matched to another off the team.
 */
function keptOf(kept: readonly ServerMember[], member: WorkspaceMember): [string, ServerMember] {
  const { person } = member;
  const before = kept.find((one) => one.person === person);
  if (person === null || before === undefined)
    throw new Error(`${person ?? member.email ?? 'A member'} is not in the workspace’s list`);
  return [person, before];
}

/** The workspace's members, read and changed, the last list the server gave remembered. */
export class MembersKeeper {
  readonly #store: MembersStore;
  #kept: readonly ServerMember[] = [];

  /** A keeper over the store. */
  constructor(store: MembersStore) {
    this.#store = store;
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
      return kept.flatMap((member) => shown(member) ?? []);
    };
  }

  /** Send the member's access as GanttApp changed it, its comment (else its summary) as why; resolves with the one kept, rejects when the server no longer lists them. */
  async save(member: WorkspaceMember, change: MemberChange): Promise<WorkspaceMember> {
    const [person, before] = keptOf(this.#kept, member);
    const sent: ServerMember = { ...before, role: member.role, access: member.access ?? {}, state: member.state };
    this.#kept = await this.#store.save(sent, change.comment === '' ? change.summary : change.comment);
    const after = this.#kept.find((one) => one.email === sent.email);
    if (after === undefined) throw new Error(`The server no longer lists ${person}`);
    return { person, role: after.role, access: accessShown(after.access), state: after.state };
  }
}

/** The members to draw «Team and access» with, or null once a failure to read them is reported. */
export function openMembers(keeper: MembersKeeper, reporter: ErrorReporter): Promise<WorkspaceMember[] | null> {
  return orReported(() => keeper.read(), reporter, { action: 'read the workspace’s members' });
}
