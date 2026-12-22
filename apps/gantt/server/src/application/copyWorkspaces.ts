// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The copy's workspaces as the running server holds them: the copy's first, opened at the start, and each other one
 * by its id, its parts made on the first request that names it.
 *
 * @remarks
 * A request names its workspace (`interface/requestWorkspace.ts`); it is served only when the person is an active
 * member of it, found as the rights guard finds them, else the person's own first workspace (`Belonging`), else the copy's first, where the rights guard lets in only its
 * members. The copy's first is the one an empty copy's first person gets as a demo, the environment and the team file
 * speak for, and the background jobs serve until they follow a workspace of their own. An agent is served from the
 * workspace its credential is of (`accessPorts.ts`).
 *
 * @security the request's workspace - a person never reaches a workspace they do not belong to
 */
import { Serial, type WorkspaceMember } from '@vikha/domain';
import type { Newcomer } from '../domain/demo.ts';
import { RefusedError } from '../domain/recording.ts';
import { madeDraft, type Workspace } from '../domain/workspace.ts';
import type { CopyWorkspace } from './workspace.ts';
import type { Belonging, Entered, Membership, SwitcherWorkspaces, Workspaces } from './workspacePorts.ts';

/** What opening a workspace beside the copy's first needs: where it is read, who belongs, how it is held. */
interface Opening {
  readonly store: Pick<Workspaces, 'byId' | 'keepBeside'>;
  readonly belonging: Belonging;
  /** The workspace held (none: one a demo is made in), its parts made as a workspace beside the copy's first. */
  readonly open: (workspace: Workspace | null) => Promise<CopyWorkspace>;
  /** Who the person with this email is in the workspace held, as the rights guard finds them; null for a stranger. */
  readonly memberOf: (held: CopyWorkspace, email: string) => Promise<WorkspaceMember | null>;
}

/** The copy's workspaces, each held once with its parts. */
export class CopyWorkspaces implements SwitcherWorkspaces {
  readonly #first: CopyWorkspace;
  readonly #opening: Opening;
  readonly #others = new Map<string, Promise<CopyWorkspace | null>>();
  /** One newcomer welcomed at a time, so two requests by one name make one workspace. */
  readonly #welcoming = new Serial();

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
    if (id === this.#first.held()?.id) return this.#first;
    const held = await this.#opened(id);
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
   * The copy's first is never refused here: the rights guard refuses a person who is not in it, as before a copy held
   * more than one workspace.
   */
  async forPerson(email: string, asked: string | null): Promise<CopyWorkspace> {
    const named = asked === null ? null : await this.#asked(email, asked);
    if (named !== null) return named;
    const own = await this.#opening.belonging.firstOf(email);
    return (own === null ? null : await this.of(own)) ?? this.#first;
  }

  /** The workspace with this id and the person's role in it, when they are an active member; null when not, or none. */
  async memberIn(id: string, email: string): Promise<Membership | null> {
    const held = await this.of(id);
    const workspace = held?.held() ?? null;
    if (held === null || workspace === null) return null;
    const member = await this.#opening.memberOf(held, email);
    return member?.state === 'active' ? { id, name: workspace.name, role: member.role } : null;
  }

  /** Whether the person belongs to any of the copy's workspaces, as its rights guard lets them in. */
  async belongs(email: string): Promise<boolean> {
    return (await this.#opening.belonging.firstOf(email)) !== null;
  }

  /**
   * The newcomer, when they belong to no workspace, gets one as its owner (#379): the copy's first when nobody owns it
   * yet, or the demo as the copy's first when it is empty, else a demo of their own beside the others.
   */
  welcome(newcomer: Newcomer): Promise<void> {
    return this.#welcoming.run(async () => {
      await this.#first.enter(newcomer.email);
      if ((await this.belongs(newcomer.email)) || (await this.#first.welcome(newcomer))) return;
      const made = await this.#opening.open(null);
      await made.welcome(newcomer);
      const id = made.held()?.id;
      if (id !== undefined) this.#others.set(id, Promise.resolve(made));
    });
  }

  /** The ids of every workspace the person belongs to: the ones they own first, each group the oldest first. */
  allOf(email: string): Promise<readonly string[]> {
    return this.#opening.belonging.allOf(email);
  }

  /**
   * A new empty workspace with this name, owned by this email, beside the copy's others; opened on its first request.
   *
   * @throws RefusedError when the name is not one, or the copy holds no workspace yet: its first person gets the demo.
   */
  async make(owner: string, name: string): Promise<Entered> {
    if (this.#first.isEmpty()) throw new RefusedError('This copy holds no workspace yet: sign in to make one');
    const kept = await this.#opening.store.keepBeside(madeDraft({ owner, name }));
    return { id: kept.id, name: kept.name };
  }

  /**
   * The workspace asked for, held, when the person may be served from it: an active member of it, as the rights guard
   * lets in (the owner, an active row, or on its team with no row); null when not.
   */
  async #asked(email: string, asked: string): Promise<CopyWorkspace | null> {
    const held = await this.of(asked);
    if (held === null || held === this.#first) return held;
    const member = await this.#opening.memberOf(held, email);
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
