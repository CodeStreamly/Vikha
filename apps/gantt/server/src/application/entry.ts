// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Entering a local copy, one without sign-in: its one person types a name and is in, as the owner.
 *
 * @remarks
 * A copy without sign-in runs on the person's own machine, which is its lock (it answers only its own host names);
 * nobody else is there and nobody is invited, so there is no team to pick from and no password. In an empty copy the
 * person gets the demo as its owner, in its PM seat, as the first sign-in with Google does; a workspace nobody owns
 * becomes theirs; one that has an owner is entered as that owner. The name typed is what the page shows; on the chart
 * they are the tracker person they said they are (`trackerMatch.ts`), else whom the team names by their email.
 */
import { personOnChart } from '../domain/trackerMatch.ts';
import type { Workspace, WorkspaceRole } from '../domain/workspace.ts';
import type { Door, SignedIn } from './signInPorts.ts';

/**
 * The email a local copy's one person is known by, where the workspace names no owner yet.
 *
 * @remarks
 * The domain keeps an owner and a person's role by an email; a local copy asks for none, so its person has this one,
 * fixed and invented: `.localhost` is reserved for the machine itself (RFC 6761), so it is never a real mailbox, and
 * the same on every start, so the person stays the owner.
 */
const LOCAL_EMAIL = 'owner@vikha.localhost';

/** The way of entering by name, as the session lists it beside the sign-in's ways. */
export const NAME_WAY = 'name';

/** The person entered, as the page is told: the name typed, the owner's email, their id on the team, their role. */
interface Entered {
  readonly name: string;
  readonly email: string;
  readonly picture: null;
  readonly member: string | null;
  readonly role: WorkspaceRole;
}

/** The copy as entering it meets it: the door signing in meets, and the workspace it holds. */
export interface EntryDoor extends Door {
  /** The workspace held now; null when the copy holds none. */
  held(): Workspace | null;
}

/** Entering a local copy by name. */
export class EntryService {
  readonly #door: EntryDoor;

  /** Entering through this door. */
  constructor(door: EntryDoor) {
    this.#door = door;
  }

  /** The person typing this name enters as the copy's owner: the demo made first in an empty copy. */
  async enter(name: string): Promise<Entered> {
    await this.#door.welcome({ id: LOCAL_EMAIL, email: LOCAL_EMAIL, name });
    await this.#door.enter(this.#email());
    return this.#named(name);
  }

  /** The person entered under this name, as the page is told; null when the copy holds no workspace any more. */
  async viewer(name: string): Promise<Entered | null> {
    return this.#door.isEmpty() ? null : this.#named(name);
  }

  /** The person entered under this name as the routes know a signed-in person; null in an empty copy. */
  async signedIn(name: string): Promise<SignedIn | null> {
    const person = await this.viewer(name);
    if (person === null) return null;
    const { email } = person;
    return { id: email, email, name, picture: null, emailVerified: true, domain: null, ways: [NAME_WAY] };
  }

  /** The owner under this name, named on the chart as the tracker person they matched, else as the team names them. */
  async #named(name: string): Promise<Entered> {
    const email = this.#email();
    const member = personOnChart(this.#door.held()?.settings.matches, await this.#door.team(), email);
    return { name, email, picture: null, member, role: this.#door.roleOf(email) };
  }

  /** The email the person is known by: the workspace's owner's, else the local one. */
  #email(): string {
    return this.#door.held()?.settings.owner ?? LOCAL_EMAIL;
  }
}
