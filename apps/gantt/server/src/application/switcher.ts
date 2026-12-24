// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace switcher (#245): every workspace a browser entered, each under the sign-in it entered with, the
 * person's role there and which one is open; a switch to another, allowed only through a sign-in that belongs to it;
 * and a new workspace made for the person, as its owner, at an address of its own (#385).
 *
 * @remarks
 * A browser keeps several sign-ins (a name typed on a local copy, an account), each with the workspaces entered with
 * it, as Slack does. A sign-in that ran out keeps its rows, by the names they had, and leads to signing in again; a
 * workspace its person no longer belongs to is not shown. A live sign-in also lists the copy's other workspaces its
 * person belongs to, under it, so one invited since is reached without signing in again. Who a sign-in names is found
 * by the caller from its tokens or its name, never from what the browser says.
 *
 * @perf A row is read per workspace a browser holds, a handful: each one's role comes from its own team and members.
 *
 * @security every switch - a workspace is entered only through a sign-in whose person is an active member of it
 */
import type { Session, SignedIn } from './signInPorts.ts';
import type { Addressed, AskedWorkspace, Entered, Membership, SwitcherWorkspaces } from './workspacePorts.ts';

/** How a browser is signed in: a name typed on a local copy, or an account's session with its email. */
export type SignInWay =
  | { readonly kind: 'name'; readonly name: string; readonly mark: string }
  | { readonly kind: 'account'; readonly session: Session; readonly email: string };

/**
 * A sign-in as a browser keeps it: its slot (one per name, one per account), when it was made in seconds since the
 * epoch (0: not told), its way, the workspaces entered with it.
 */
export interface KeptSignIn {
  readonly slot: string;
  readonly at: number;
  readonly way: SignInWay;
  readonly entered: readonly Entered[];
}

/** The browser's sign-ins once one entered a workspace: the ones to keep as they now are, and the slots to drop. */
interface Reentered {
  readonly kept: readonly KeptSignIn[];
  readonly dropped: readonly string[];
}

/**
 * The browser's sign-ins once this one entered this workspace (none: entered nothing new): the workspace is entered
 * with this sign-in only, moved out of any other, and a sign-in left with no workspace is dropped.
 */
export function enteredWith(held: readonly KeptSignIn[], signIn: KeptSignIn, workspace: Entered | null): Reentered {
  const others = held.filter((other) => other.slot !== signIn.slot);
  const own = held.find((other) => other.slot === signIn.slot)?.entered ?? signIn.entered;
  if (workspace === null) return { kept: [{ ...signIn, entered: own }], dropped: [] };
  const without = (entered: readonly Entered[]): Entered[] => entered.filter((one) => one.id !== workspace.id);
  const moved = others.filter((other) => other.entered.some((one) => one.id === workspace.id));
  const left = moved.map((other) => ({ ...other, entered: without(other.entered) }));
  const isIn = own.some((one) => one.id === workspace.id);
  const entered = isIn ? own.map((one) => (one.id === workspace.id ? workspace : one)) : [...own, workspace];
  return {
    kept: [{ ...signIn, entered }, ...left.filter((one) => one.entered.length > 0)],
    dropped: left.filter((one) => one.entered.length === 0).map((one) => one.slot),
  };
}

/** A sign-in a browser keeps: who it names now (null: it ran out), how it shows, the workspaces entered with it. */
export interface HeldSignIn {
  readonly person: SignedIn | null;
  /** The account's email; null for a name, which has no address of its own. */
  readonly email: string | null;
  readonly entered: readonly Entered[];
}

/** One row of the switcher: the workspace, the email it is entered with, the role there (null: ran out). */
interface SwitcherRow {
  readonly id: string;
  readonly name: string;
  /** The workspace's own part of its address; null when the sign-in ran out: a browser remembers only the name. */
  readonly address: string | null;
  /** The workspace's icon; null when it has none, or the sign-in ran out. */
  readonly logo: string | null;
  /** The address the person signs in with there; null when they entered by name. */
  readonly email: string | null;
  readonly role: Membership['role'] | null;
  readonly current: boolean;
  readonly expired: boolean;
}

/** The rows found so far and the workspaces they hold, the open one, and the sign-in being listed. */
interface Listing {
  readonly rows: SwitcherRow[];
  readonly seen: Set<string>;
  readonly open: string | null;
}

/** The workspace switcher over the copy's workspaces. */
export class WorkspaceSwitcher {
  readonly #workspaces: SwitcherWorkspaces;

  /** Over these workspaces. */
  constructor(workspaces: SwitcherWorkspaces) {
    this.#workspaces = workspaces;
  }

  /**
   * The switcher's rows, the open one marked: first each workspace entered, under the first sign-in that entered it,
   * then the others each live sign-in's person belongs to.
   */
  async rows(held: readonly HeldSignIn[], open: string | null): Promise<SwitcherRow[]> {
    const listing: Listing = { rows: [], seen: new Set(), open };
    for (const signIn of held) await this.#entered(listing, signIn);
    for (const signIn of held) await this.#others(listing, signIn);
    return listing.rows;
  }

  /**
   * Which of the browser's sign-ins enters this workspace: the first that entered it, else the first live one whose
   * person belongs to it; null when none does, a sign-in that ran out included.
   */
  async enteredBy(
    held: readonly HeldSignIn[],
    id: string,
  ): Promise<{ readonly at: number; readonly workspace: Membership } | null> {
    const entered = held.findIndex((signIn) => signIn.entered.some((workspace) => workspace.id === id));
    const order = entered < 0 ? held.map((_, at) => at) : [entered];
    for (const at of order) {
      const email = held[at]?.person?.email;
      const workspace = email === undefined ? null : await this.#workspaces.memberIn(id, email);
      if (workspace !== null) return { at, workspace };
    }
    return null;
  }

  /** The person's place in this workspace; null when they are no active member of it, or there is none. */
  memberIn(id: string, email: string): Promise<Membership | null> {
    return this.#workspaces.memberIn(id, email);
  }

  /** Every workspace the person is an active member of: the ones they own first, each group the oldest first. */
  async memberships(email: string): Promise<Membership[]> {
    const found: Membership[] = [];
    for (const id of await this.#workspaces.allOf(email)) {
      const membership = await this.#workspaces.memberIn(id, email);
      if (membership !== null) found.push(membership);
    }
    return found;
  }

  /** Whether a new workspace may have this address; why not is never told. */
  isFree(address: string): Promise<boolean> {
    return this.#workspaces.isFree(address);
  }

  /**
   * A new workspace as asked, owned by the person.
   *
   * @throws RefusedError when the name or the address is not one, or the copy holds no workspace yet;
   * AddressTakenError when the address is not available.
   */
  add({ id, email, name }: SignedIn, asked: AskedWorkspace): Promise<Addressed> {
    return this.#workspaces.make({ id, email, name }, asked);
  }

  /** The rows of the workspaces the sign-in entered, not listed yet: by their names then once it ran out. */
  async #entered(listing: Listing, signIn: HeldSignIn): Promise<void> {
    for (const entered of signIn.entered) {
      if (listing.seen.has(entered.id)) continue;
      listing.seen.add(entered.id);
      const email = signIn.person?.email;
      if (email === undefined) {
        const { id, name } = entered;
        const ranOut = { address: null, logo: null, email: signIn.email, role: null, expired: true };
        listing.rows.push({ id, name, ...ranOut, current: id === listing.open });
      } else {
        this.#listed(listing, signIn.email, await this.#workspaces.memberIn(entered.id, email));
      }
    }
  }

  /** The rows of the other workspaces a live sign-in's person belongs to, not listed yet. */
  async #others(listing: Listing, signIn: HeldSignIn): Promise<void> {
    const email = signIn.person?.email;
    if (email === undefined) return;
    for (const id of await this.#workspaces.allOf(email)) {
      if (listing.seen.has(id)) continue;
      listing.seen.add(id);
      this.#listed(listing, signIn.email, await this.#workspaces.memberIn(id, email));
    }
  }

  /** The row of a workspace the live sign-in's person is in, under its email; none when they are not. */
  #listed(listing: Listing, email: string | null, membership: Membership | null): void {
    if (membership === null) return;
    listing.rows.push({ ...membership, email, current: membership.id === listing.open, expired: false });
  }
}
