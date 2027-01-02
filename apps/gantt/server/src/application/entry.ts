// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Entering a copy on its own machine by name (#379): each name a person of its own, in the workspaces that are its own.
 *
 * @remarks
 * A local copy runs on the person's own machine, which is its lock (it answers only its own host names); a name needs
 * no password and no invite. The copy keeps every name entered, once whatever its case or spacing, as first spelt,
 * and lists them at sign-in; a name leaves the list with its last workspace, and only entering by it brings it back.
 * A name is known by an address of its own (`domain/enteredNames.ts`), so the copy's
 * workspaces keep each name's data apart as they keep two accounts'. A name new to the copy is in no workspace until it
 * makes one (#386): entering makes none, and only hands it the copy's first when nobody owns that yet. An older version knew a local copy's one person by `owner@vikha.localhost`: the first name entered into
 * a copy whose workspace that address holds takes the address, so its workspace stays reachable. On the chart a name
 * is the tracker person it said it is (`trackerMatch.ts`), else whom the team names by its address.
 *
 * A name is no way into a workspace entered by its owner's account alone (`domain/accountAlone.ts`, #768): one that is
 * in no other is nobody and is not listed, though kept, since such a workspace opens by the names again when its owner's
 * account no longer gets in.
 *
 * An account that signs in on the copy's own machine is met as a name is: anyone's comes in, and nothing is made for it.
 */
import { nameEmail, nameKey } from '../domain/enteredNames.ts';
import { personOnChart } from '../domain/trackerMatch.ts';
import type { WorkspaceRole } from '../domain/workspace.ts';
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
export type EntryDoor = Pick<Door, 'team' | 'roleOf' | 'held'>;

/** The copy as entering by name meets it: the names it keeps, who belongs, the workspace nobody owns yet. */
export interface NamedCopy {
  readonly names: EnteredNames;
  /** Whether the person belongs to any of the copy's workspaces, as its rights guard lets them in: the one `at` first. */
  readonly belongs: (email: string, at?: string | null) => Promise<boolean>;
  /** Whether the person belongs to this one of them, their name a way into it, with no other looked at. */
  readonly isIn: (id: string, email: string) => Promise<boolean>;
  /** Whether each workspace of the person's is entered by its owner's account alone, so that their name opens none. */
  readonly isShut: (email: string) => Promise<boolean>;
  /** Whether the copy holds no workspace at all. */
  readonly holdsNone: () => Promise<boolean>;
  /** The person owns the copy's first workspace from now on, when it has no owner yet. */
  readonly claim: (email: string) => Promise<void>;
}

/** A name the copy keeps, as the routes know a signed-in person, and whether it is in a workspace of the copy. */
interface NamedStanding {
  readonly person: SignedIn;
  readonly isIn: boolean;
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

  /** The person entering by this name, kept, the owner of the copy's first workspace when it had none. */
  async enter(name: string): Promise<KeptName> {
    const kept = await this.kept(name);
    await this.#copy.claim(kept.email);
    return kept;
  }

  /** Whether this name opens no workspace, though it is in one: each of its own is entered by its owner's account alone. */
  async isShut(name: string): Promise<boolean> {
    const kept = await this.#copy.names.byKey(nameKey(name));
    return this.#copy.isShut(kept?.email ?? nameEmail(name));
  }

  /** The way into a copy on its own machine for an account that signs in: anyone, as by a name. */
  entrance(): Entrance {
    return {
      admits: () => Promise.resolve(null),
      enters: async ({ email }) => {
        await this.#copy.claim(email);
        return null;
      },
    };
  }

  /** The person by this name, as the page is told; null when they belong to no workspace (any more). */
  async viewer(name: string): Promise<Entered | null> {
    const kept = await this.#known(name);
    return kept !== null && (await this.#copy.belongs(kept.email)) ? this.#named(kept) : null;
  }

  /** The person by this name as the routes know a signed-in person; null when they belong to no workspace. */
  async signedIn(name: string): Promise<SignedIn | null> {
    const standing = await this.standing(name);
    return standing?.isIn === true ? standing.person : null;
  }

  /**
   * The person by this name, in a workspace or in none; null for a name the copy does not keep, or one
   * that opens none of its workspaces.
   *
   * @remarks
   * The workspace with the id `at`, where one is given, is looked at first, and alone when they are in it.
   *
   * @security a name in no workspace - somebody only where `isIn` holds; the rest may only be told so and make one
   */
  async standing(name: string, at: string | null = null): Promise<NamedStanding | null> {
    const kept = await this.#known(name);
    if (kept === null) return null;
    const { email } = kept;
    const isThere = at !== null && (await this.#copy.isIn(at, email));
    if (!isThere && (await this.#copy.isShut(email))) return null;
    const from = { picture: null, emailVerified: true, domain: null, ways: [NAME_WAY] };
    const person = { id: email, email, name: kept.name, ...from };
    return { person, isIn: isThere || (await this.#copy.belongs(email)) };
  }

  /** The person's workspace was deleted: their name is kept no more, unless they belong to another workspace. */
  async forget(email: string): Promise<void> {
    const isTheirs = (await this.#copy.belongs(email)) || (await this.#copy.isShut(email));
    if (!isTheirs) await this.#copy.names.drop(email);
  }

  /** Every name the copy keeps that may open something, as first spelt, the last used first. */
  async known(): Promise<string[]> {
    const all = await this.#copy.names.all();
    const shut = await Promise.all(all.map(({ email }) => this.#copy.isShut(email)));
    return all.filter((_, at) => shut[at] === false).map(({ name }) => name);
  }

  /** The person by this name, in the workspace served: named on the chart as the tracker person they matched. */
  async #named(kept: KeptName): Promise<Entered> {
    const { name, email } = kept;
    const member = personOnChart(this.#door.held()?.settings ?? {}, await this.#door.team(), email);
    return { name, email, picture: null, member, role: this.#door.roleOf(email) };
  }

  /** The name as kept, or kept now as a member's; null for a name that is neither. */
  async #known(name: string): Promise<KeptName | null> {
    return (await this.#copy.names.byKey(nameKey(name))) ?? (await this.#keptAsMember(name));
  }

  /**
   * The name as kept; kept now when it is not: as a member's, else with its own address.
   *
   * @throws Error when its own address is another name's, which a 64-bit hash makes all but impossible.
   */
  async kept(name: string): Promise<KeptName> {
    const kept = (await this.#known(name)) ?? (await this.#keptWith(name, nameEmail(name)));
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
