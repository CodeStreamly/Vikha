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
 * by the caller from its tokens or its name, never from what the browser says. The day a person last came into a
 * workspace is kept as they enter it (#388), never as an open page is read again. Whether the open workspace is the
 * copy's last (#464), which its delete says, is told to its owner alone.
 *
 * @perf What the rows of a sign-in need is read of all its workspaces together (`listedWorkspaces.ts`), not row by row.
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
export interface Reentered {
  readonly kept: readonly KeptSignIn[];
  readonly dropped: readonly string[];
}

/** Those of these sign-ins that had entered this workspace, moved out of each: one left with no workspace is dropped. */
export function movedOut(held: readonly KeptSignIn[], { id }: Entered): Reentered {
  const left = held
    .filter(({ entered }) => entered.some((one) => one.id === id))
    .map((signIn) => ({ ...signIn, entered: signIn.entered.filter((one) => one.id !== id) }));
  return {
    kept: left.filter(({ entered }) => entered.length > 0),
    dropped: left.filter(({ entered }) => entered.length === 0).map(({ slot }) => slot),
  };
}

/**
 * The browser's sign-ins once this one entered this workspace (none: entered nothing new): the workspace is entered
 * with this sign-in only, moved out of any other, and a sign-in left with no workspace is dropped.
 */
export function enteredWith(held: readonly KeptSignIn[], signIn: KeptSignIn, workspace: Entered | null): Reentered {
  const others = held.filter((other) => other.slot !== signIn.slot);
  const own = held.find((other) => other.slot === signIn.slot)?.entered ?? signIn.entered;
  if (workspace === null) return { kept: [{ ...signIn, entered: own }], dropped: [] };
  const { kept, dropped } = movedOut(others, workspace);
  const isIn = own.some((one) => one.id === workspace.id);
  const entered = isIn ? own.map((one) => (one.id === workspace.id ? workspace : one)) : [...own, workspace];
  return { kept: [{ ...signIn, entered }, ...kept], dropped };
}

/** A sign-in a browser keeps: who it names now (null: it ran out), how it shows, the workspaces entered with it. */
export interface HeldSignIn {
  readonly person: SignedIn | null;
  /** The account's email; null for a name, which has no address of its own. */
  readonly email: string | null;
  /** The name entered on the copy's own machine; null for an account. */
  readonly name: string | null;
  readonly entered: readonly Entered[];
}

/** A sign-in that has not run out. */
type LiveSignIn = HeldSignIn & { readonly person: SignedIn };

/** Whether the sign-in still names its person. */
function isLive(signIn: HeldSignIn): signIn is LiveSignIn {
  return signIn.person !== null;
}

/** One row of the switcher: the workspace, the email it is entered with, the role there (null: ran out). */
export interface SwitcherRow {
  readonly id: string;
  readonly name: string;
  /** The workspace's own part of its address; null when the sign-in ran out: a browser remembers only the name. */
  readonly address: string | null;
  /** The workspace's icon; null when it has none, or the sign-in ran out. */
  readonly logo: string | null;
  /** The address the person signs in with there; null when they entered by name. */
  readonly email: string | null;
  /** The name the person entered by; null for an account. */
  readonly person: string | null;
  readonly role: Membership['role'] | null;
  /** How many people are in it; null when the sign-in ran out. */
  readonly members: number | null;
  /** The day the person last came into it; null when none is kept, or the sign-in ran out. */
  readonly lastIn: string | null;
  readonly current: boolean;
  readonly expired: boolean;
  /** Whether the copy holds no other workspace; only in the row of the open one, to its owner, who may delete it. */
  readonly last?: boolean;
}

/** The rows found so far and the workspaces they hold, the open one, and the sign-in being listed. */
interface Listing {
  readonly rows: SwitcherRow[];
  readonly seen: Set<string>;
  readonly open: string | null;
}

/** Those of these workspaces that no row was looked for yet, each once; they count as looked for from now on. */
function unseen<T extends Pick<Entered, 'id'>>({ seen }: Listing, those: readonly T[]): T[] {
  const left: T[] = [];
  for (const one of those) {
    if (seen.has(one.id)) continue;
    seen.add(one.id);
    left.push(one);
  }
  return left;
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
   * Which of the browser's sign-ins enters this workspace, and its person: the first that entered it, else the
   * first live one whose person belongs to it; null when none does, a sign-in that ran out included.
   */
  async enteredBy(
    held: readonly HeldSignIn[],
    id: string,
  ): Promise<{ readonly at: number; readonly person: SignedIn; readonly workspace: Membership } | null> {
    const entered = held.findIndex((signIn) => signIn.entered.some((workspace) => workspace.id === id));
    const order = entered < 0 ? held.map((_, at) => at) : [entered];
    for (const at of order) {
      const person = held[at]?.person ?? null;
      if (person === null) continue;
      const workspace = await this.#workspaces.memberIn(id, person.email);
      if (workspace !== null) return { at, person, workspace };
    }
    return null;
  }

  /** The person's place in this workspace; null when they are no active member of it, or there is none. */
  memberIn(id: string, email: string): Promise<Membership | null> {
    return this.#workspaces.memberIn(id, email);
  }

  /** Keep that the person came into this workspace today. */
  cameIn(id: string, email: string): Promise<void> {
    return this.#workspaces.cameIn(id, email);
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

  /**
   * Whether the person chooses where to go once signed in: an invitation waits for them, or other than one workspace is
   * theirs.
   */
  async shouldChoose(email: string, isInvited: boolean): Promise<boolean> {
    return isInvited || (await this.memberships(email)).length !== 1;
  }

  /** Whether a new workspace may have this address; why not is never told. */
  isFree(address: string): Promise<boolean> {
    return this.#workspaces.isFree(address);
  }

  /**
   * A new workspace as asked, owned by the person.
   *
   * @throws RefusedError when the name or the address is not one; AddressTakenError when the address is not available.
   */
  add({ id, email, name }: SignedIn, asked: AskedWorkspace): Promise<Addressed> {
    return this.#workspaces.make({ id, email, name }, asked);
  }

  /** The copy's first workspace as asked, owned by the person; null, and nothing made, when the copy holds any. */
  addFirst({ id, email, name }: SignedIn, asked: AskedWorkspace): Promise<Addressed | null> {
    return this.#workspaces.makeFirst({ id, email, name }, asked);
  }

  /** The rows of the workspaces the sign-in entered, not listed yet: by their names then once it ran out. */
  async #entered(listing: Listing, signIn: HeldSignIn): Promise<void> {
    const entered = unseen(listing, signIn.entered);
    if (isLive(signIn)) {
      await this.#listed(listing, signIn, entered);
      return;
    }
    const unknown = { address: null, logo: null, role: null, members: null, lastIn: null };
    const under = { email: signIn.email, person: signIn.name };
    for (const { id, name } of entered) {
      listing.rows.push({ id, name, ...unknown, ...under, current: id === listing.open, expired: true });
    }
  }

  /** The rows of the other workspaces a live sign-in's person belongs to, not listed yet. */
  async #others(listing: Listing, signIn: HeldSignIn): Promise<void> {
    if (!isLive(signIn)) return;
    const all = (await this.#workspaces.allOf(signIn.person.email)).map((id) => ({ id }));
    await this.#listed(listing, signIn, unseen(listing, all));
  }

  /** The rows of those of these workspaces the live sign-in's person is in, read together, under its email or name. */
  async #listed(listing: Listing, signIn: LiveSignIn, those: readonly Pick<Entered, 'id'>[]): Promise<void> {
    const { person, email, name } = signIn;
    const ids = those.map(({ id }) => id);
    for (const listed of await this.#workspaces.listedFor(ids, person.email)) {
      const isCurrent = listed.id === listing.open;
      const last = isCurrent && listed.role === 'owner' ? { last: await this.#workspaces.isOnly(listed.id) } : {};
      listing.rows.push({ ...listed, email, person: name, current: isCurrent, expired: false, ...last });
    }
  }
}
