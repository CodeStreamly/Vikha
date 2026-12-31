// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The copy's workspaces as the running server holds them: the copy's first, opened at the start, and each other one
 * by its id, its parts made on the first request that names it.
 *
 * @remarks
 * A request names its workspace (`interface/requestWorkspace.ts`); it is served only when the person is an active
 * member of it, found as the rights guard finds them, else the person's own first workspace (`Belonging`), else the
 * copy's first, where the rights guard lets in only its members. The copy's first is the one made while the copy holds
 * none, the environment and the team file speak for, and the background jobs serve until they follow a
 * workspace of their own. A workspace entered by its owner's account alone (#768) is no name's, the first included.
 * An agent is served from a workspace its credential is of (`accessPorts.ts`).
 *
 * @security the request's workspace - a person never reaches a workspace they do not belong to
 */
import { mailboxOf } from '../domain/enteredNames.ts';
import type { Newcomer } from '../domain/newcomers.ts';
import { givenName, madeDraft, type Workspace } from '../domain/workspace.ts';
import { givenAddress, isAddress, isReserved } from '../domain/workspaceAddress.ts';
import { addressedAs, membershipOf } from './membership.ts';
import type { TeamAccess } from './teamAccess.ts';
import type { CopyWorkspace } from './workspace.ts';
import type {
  Addressed,
  AskedName,
  AskedWorkspace,
  Belonging,
  ListedWorkspace,
  Membership,
  SwitcherWorkspaces,
  Visits,
  Workspaces,
} from './workspacePorts.ts';

/** What opening one beside the copy's first needs: where it is read, who belongs, who came in when, how it is held. */
interface Opening {
  readonly store: Pick<Workspaces, 'byId' | 'holdsAny' | 'isAddressFree' | 'isOnly' | 'keepBeside'>;
  readonly belonging: Belonging;
  readonly visits: Visits;
  /** The workspace held (none: one a demo is made in), its parts made as a workspace beside the copy's first. */
  readonly open: (workspace: Workspace | null) => Promise<CopyWorkspace>;
  /** Who is in the workspace held, as its rights guard finds them. */
  readonly teamOf: (held: CopyWorkspace) => Pick<TeamAccess, 'memberOf' | 'wordOf' | 'members' | 'isByAccountAlone'>;
}

/** The name and the address as they are kept (null: made from the name); refused when either is not one. */
function namedAs({ name, address }: AskedName): AskedName {
  return { name: givenName(name), address: address === null ? null : givenAddress(address) };
}

/** The copy's workspaces, each held once with its parts. */
export class CopyWorkspaces implements SwitcherWorkspaces {
  readonly #first: CopyWorkspace;
  readonly #opening: Opening;
  readonly #others = new Map<string, Promise<CopyWorkspace | null>>();

  /** The copy's first workspace, the others opened as they are named. */
  constructor(first: CopyWorkspace, opening: Opening) {
    this.#first = first;
    this.#opening = opening;
  }

  /** The copy's first workspace, held whether or not it holds one. */
  first(): CopyWorkspace {
    return this.#first;
  }

  /**
   * The workspace with this id, held with its parts; null when the copy has none by it (deleted, or never).
   *
   * @remarks
   * None is not remembered, so a workspace made since, by this server or another over the same database, is found the
   * next time it is named.
   */
  async of(id: string): Promise<CopyWorkspace | null> {
    if (id === this.#first.held()?.id) await this.#first.heldAsKept();
    if (id === this.#first.held()?.id) return this.#first;
    const held = await this.#opened(id);
    await held?.heldAsKept();
    if (held === null || held.isEmpty()) {
      this.#others.delete(id);
      return null;
    }
    return held;
  }

  /**
   * The workspace a person's request is served from: the one it asks for when they belong to it, else their own
   * first, else the copy's first.
   *
   * @remarks
   * The copy's first is refused here to a name alone, while it is entered by its owner's account: anybody else who is
   * not in it the rights guard refuses, as before a copy held more than one workspace.
   */
  async forPerson(email: string, asked: string | null): Promise<CopyWorkspace> {
    const named = asked === null ? null : await this.#asked(email, asked);
    if (named !== null) return named;
    const [own] = await this.allOf(email);
    return (own === undefined ? null : await this.of(own)) ?? this.#first;
  }

  /** The workspace with this id and the person's role in it, when they are an active member; null when not, or none. */
  async memberIn(id: string, email: string): Promise<Membership | null> {
    const held = await this.of(id);
    const workspace = held?.held() ?? null;
    if (held === null || workspace === null) return null;
    return membershipOf(workspace, this.#opening.teamOf(held), email);
  }

  /** The workspace as the person's list shows it: with how many are in it by now, and the day they last came in. */
  async listedFor(id: string, email: string): Promise<ListedWorkspace | null> {
    const [held, membership] = [await this.of(id), await this.memberIn(id, email)];
    if (held === null || membership === null) return null;
    const { teamOf, visits } = this.#opening;
    const [people, lastIn] = await Promise.all([teamOf(held).members(), visits.lastOf(id, email.toLowerCase())]);
    return { ...membership, members: people.filter(({ state }) => state === 'active').length, lastIn };
  }

  /** Keep that the person came into the workspace on this day of its own. */
  async cameIn(id: string, email: string): Promise<void> {
    const held = await this.of(id);
    if (held !== null) await this.#opening.visits.keep(id, email.toLowerCase(), held.parts().clock.today());
  }

  /** The person owns the copy's first workspace from now on, when it has no owner yet; nothing is made for them. */
  claim(email: string): Promise<void> {
    return this.#first.enter(email);
  }

  /** Whether the copy holds no workspace at all, neither its first nor one beside it. */
  async holdsNone(): Promise<boolean> {
    return this.#first.isEmpty() && !(await this.#opening.store.holdsAny());
  }

  /** A demo beside the copy's others, its maker its owner, held with its parts: named and addressed as asked. */
  async #demo(maker: Newcomer, asked: AskedName): Promise<Workspace> {
    const made = await this.#opening.open(null);
    await made.welcome(maker, asked);
    const kept = made.held();
    if (kept === null) throw new Error('A demo was made and is not held');
    this.#others.set(kept.id, Promise.resolve(made));
    return kept;
  }

  /** Whether the person belongs to any of the copy's workspaces, as its rights guard lets them in. */
  async belongs(email: string): Promise<boolean> {
    return (await this.allOf(email)).length > 0;
  }

  /** Whether the person is known by a name, and each workspace of theirs is entered by its owner's account alone. */
  async isShut(email: string): Promise<boolean> {
    const [all, open] = [await this.#opening.belonging.allOf(email), await this.allOf(email)];
    return all.length > 0 && open.length === 0;
  }

  /** The ids of every workspace the person is let into, those they own first, the oldest first: a name's, if names open it. */
  async allOf(email: string): Promise<readonly string[]> {
    const all = await this.#opening.belonging.allOf(email);
    if (mailboxOf(email) !== null) return all;
    const places = await Promise.all(all.map((id) => this.memberIn(id, email)));
    return all.filter((_, at) => places[at] !== null);
  }

  /** Whether the copy holds no workspace but this one, whoever the others are of. */
  isOnly(id: string): Promise<boolean> {
    return this.#opening.store.isOnly(id);
  }

  /** Whether a new workspace may have this address; why not is never told. */
  async isFree(address: string): Promise<boolean> {
    return isAddress(address) && !isReserved(address) && (await this.#opening.store.isAddressFree(address));
  }

  /**
   * A new workspace as asked, owned by its maker: the copy's first while it holds none (#386), else one beside the
   * others, an empty one opened on its first request.
   *
   * @remarks
   * A copy whose first was deleted still makes one, for a person left in none too (#388).
   *
   * @throws RefusedError when the name or the address is not one; AddressTakenError when the address is another
   * workspace's or kept for Vikha.
   */
  async make(maker: Newcomer, asked: AskedWorkspace): Promise<Addressed> {
    const first = await this.makeFirst(maker, asked);
    if (first !== null) return first;
    const { name, address } = namedAs(asked);
    if (asked.start === 'example') return addressedAs(await this.#demo(maker, { name, address }));
    return addressedAs(await this.#opening.store.keepBeside(madeDraft({ maker, name }), address));
  }

  /**
   * The copy's first workspace made as asked, owned by its maker; null, and nothing made, when the copy holds any,
   * one another server or person made meanwhile included.
   *
   * @throws RefusedError and AddressTakenError as {@link CopyWorkspaces.make}.
   */
  async makeFirst(maker: Newcomer, asked: AskedWorkspace): Promise<Addressed | null> {
    const named = namedAs(asked);
    if (!(await this.holdsNone())) return null;
    const isMade =
      asked.start === 'example'
        ? await this.#first.welcome(maker, named)
        : await this.#first.start(madeDraft({ maker, name: named.name }), named.address);
    const held = isMade ? this.#first.held() : null;
    return held === null ? null : addressedAs(held);
  }

  /**
   * The workspace asked for, held, when the person may be served from it: an active member of it, as the rights guard
   * lets in (the owner, an active row, or on its team with no row); null when not.
   */
  async #asked(email: string, asked: string): Promise<CopyWorkspace | null> {
    const held = await this.of(asked);
    if (held === null) return null;
    const team = this.#opening.teamOf(held);
    const isShut = await (mailboxOf(email) === null ? team.isByAccountAlone() : false);
    if (held === this.#first && !isShut) return held;
    const member = await team.memberOf(email);
    return member?.state === 'active' ? held : null;
  }

  /**
   * The workspace with this id read and held, remembered once opening starts so two requests open it once.
   *
   * @remarks
   * Only the request that started a failed opening forgets it, so the next request opens it again; one that joined it
   * forgets nothing, and so never drops an opening started after it failed.
   */
  async #opened(id: string): Promise<CopyWorkspace | null> {
    const joined = this.#others.get(id);
    if (joined !== undefined) return joined;
    const opening = this.#read(id);
    this.#others.set(id, opening);
    try {
      return await opening;
    } catch (error: unknown) {
      this.#others.delete(id);
      throw error;
    }
  }

  /** The workspace with this id read and held; null when there is none. */
  async #read(id: string): Promise<CopyWorkspace | null> {
    const workspace = await this.#opening.store.byId(id);
    return workspace === null ? null : this.#opening.open(workspace);
  }
}
