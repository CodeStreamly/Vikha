// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Entering a copy on its own machine by name (#379): each name a person of its own, with a workspace of its own.
 *
 * @remarks
 * A local copy runs on the person's own machine, which is its lock (it answers only its own host names); a name needs
 * no password and no invite. The copy keeps every name entered, once whatever its case or spacing, as first spelt,
 * and lists them at sign-in; a name leaves the list with its last workspace, and only entering by it brings it back.
 * A name is known by an address of its own (`domain/enteredNames.ts`), so the copy's
 * workspaces keep each name's data apart as they keep two accounts': a name that belongs nowhere gets a workspace,
 * the copy's first when nobody owns it yet or the copy is empty, else a demo of its own beside the others, that name
 * its owner. An older version knew a local copy's one person by `owner@vikha.localhost`: the first name entered into
 * a copy whose workspace that address holds takes the address, so its workspace stays reachable. On the chart a name
 * is the tracker person it said it is (`trackerMatch.ts`), else whom the team names by its address.
 *
 * An account that signs in on the copy's own machine is met as a name is: one that belongs nowhere gets a workspace.
 */
import { nameEmail, nameKey } from '../domain/enteredNames.ts';
import type { Newcomer } from '../domain/demo.ts';
import { personOnChart } from '../domain/trackerMatch.ts';
import type { Workspace, WorkspaceRole } from '../domain/workspace.ts';
import type { Door, EnteredNames, Entrance, KeptName, SignedIn } from './signInPorts.ts';

/** The address an older version gave a local copy's one person: the first name entered into its copy takes it. */
const OLDER_EMAIL = 'owner@vikha.localhost';

/** The way of entering by name, as the session lists it beside the sign-in's ways. */
export const NAME_WAY = 'name';

/** The person entered, as the page is told: the name, its address, its id on the team, its role. */
interface Entered {
  readonly name: string;
  readonly email: string;
  readonly picture: null;
  readonly member: string | null;
  readonly role: WorkspaceRole;
}

/** The workspace a request is served from, as entering meets it: the door signing in meets, and what it holds. */
export interface EntryDoor extends Pick<Door, 'team' | 'roleOf'> {
  /** The workspace held now; null when it holds none. */
  held(): Workspace | null;
}

/** The copy as entering by name meets it: the names it keeps, who belongs, a workspace for a newcomer. */
export interface NamedCopy {
  readonly names: EnteredNames;
  /** Whether the person belongs to any of the copy's workspaces, as its rights guard lets them in. */
  readonly belongs: (email: string) => Promise<boolean>;
  /** The newcomer, when they belong to no workspace, gets one as its owner: the copy's first, else a demo beside. */
  welcome(newcomer: Newcomer): Promise<void>;
}

/** Entering a local copy by name, served from one of its workspaces. */
export class EntryService {
  readonly #door: EntryDoor;
  readonly #copy: NamedCopy;

  /** Entering this copy, served from the workspace behind this door. */
  constructor(door: EntryDoor, copy: NamedCopy) {
    this.#door = door;
    this.#copy = copy;
  }

  /** The person entering by this name, kept, with a workspace of their own when they belong to none. */
  async enter(name: string): Promise<KeptName> {
    const kept = await this.#kept(name);
    await this.#copy.welcome({ id: kept.email, email: kept.email, name: kept.name });
    return kept;
  }

  /** The way into a copy on its own machine for an account that signs in: anyone, as by a name, with a workspace. */
  entrance(): Entrance {
    return {
      admits: () => Promise.resolve(null),
      enters: async ({ id, email, name }) => {
        await this.#copy.welcome({ id, email, name });
        return null;
      },
    };
  }

  /** The person by this name, as the page is told; null when they belong to no workspace (any more). */
  async viewer(name: string): Promise<Entered | null> {
    const kept = (await this.#copy.names.byKey(nameKey(name))) ?? (await this.#keptAsMember(name));
    return kept !== null && (await this.#copy.belongs(kept.email)) ? this.#named(kept) : null;
  }

  /** The person by this name as the routes know a signed-in person; null when they belong to no workspace. */
  async signedIn(name: string): Promise<SignedIn | null> {
    const person = await this.viewer(name);
    if (person === null) return null;
    const { email } = person;
    return { id: email, email, name: person.name, picture: null, emailVerified: true, domain: null, ways: [NAME_WAY] };
  }

  /** The person's workspace was deleted: their name is kept no more, unless they belong to another workspace. */
  async forget(email: string): Promise<void> {
    if (!(await this.#copy.belongs(email))) await this.#copy.names.drop(email);
  }

  /** Every name the copy keeps, as first spelt, the first entered first. */
  async known(): Promise<string[]> {
    return (await this.#copy.names.all()).map((kept) => kept.name);
  }

  /** The person by this name, in the workspace served: named on the chart as the tracker person they matched. */
  async #named(kept: KeptName): Promise<Entered> {
    const { name, email } = kept;
    const member = personOnChart(this.#door.held()?.settings.matches, await this.#door.team(), email);
    return { name, email, picture: null, member, role: this.#door.roleOf(email) };
  }

  /**
   * The name as kept; kept now when it is not: as a member's, else with its own address.
   *
   * @throws Error when its own address is another name's, which a 64-bit hash makes all but impossible.
   */
  async #kept(name: string): Promise<KeptName> {
    const kept =
      (await this.#copy.names.byKey(nameKey(name))) ??
      (await this.#keptAsMember(name)) ??
      (await this.#keptWith(name, nameEmail(name)));
    if (kept === null) throw new Error(`The address of the name ${name} is another name's`);
    return kept;
  }

  /**
   * The name kept now with an address that belongs to a workspace: the older one when no name has taken it, else its
   * own; null, and nothing kept, when neither does, so a browser that still holds a forgotten name never lists it.
   */
  async #keptAsMember(name: string): Promise<KeptName | null> {
    for (const email of [OLDER_EMAIL, nameEmail(name)]) {
      const kept = (await this.#copy.belongs(email)) ? await this.#keptWith(name, email) : null;
      if (kept !== null) return kept;
    }
    return null;
  }

  /** The name kept now with this address, or as another request kept it meanwhile; null when the address is taken. */
  async #keptWith(name: string, email: string): Promise<KeptName | null> {
    const key = nameKey(name);
    return (await this.#copy.names.keep(key, { name, email })) ?? (await this.#copy.names.byKey(key));
  }
}
