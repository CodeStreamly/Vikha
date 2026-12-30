// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The copy's workspaces in memory, its mark and the history of their settings, for the copy over memory (`copying.ts`),
 * and the day each person last came into each (#388).
 */
import type { WorkspaceMember } from '@vikha/domain';
import type { CopyWorkspaces } from '../src/application/copyWorkspaces.ts';
import type { Workspaces } from '../src/application/ports.ts';
import type {
  Belonging,
  ExampleRows,
  Visits,
  WorkspaceEntry,
  WorkspaceFiles,
} from '../src/application/workspacePorts.ts';
import { wordOfMember, type RoleWord } from '../src/domain/rolesTold.ts';
import type { TeamToml } from '../src/domain/team.ts';
import type { Workspace, WorkspaceDraft } from '../src/domain/workspace.ts';
import { addressChoice, AddressTakenError, freeAddress } from '../src/domain/workspaceAddress.ts';
import { MemoryPairs } from './support.ts';

/** The day each person last came into each workspace, in memory, by the workspace's id and their email. */
export class MemoryVisits extends MemoryPairs<string> implements Visits {
  /** The day kept for the person in this workspace. */
  lastOf(workspace: string, email: string): Promise<string | null> {
    return this.get(workspace, email);
  }

  /** Keep the day, over the one kept before. */
  keep(workspace: string, email: string, day: string): Promise<void> {
    return this.put(workspace, email, day);
  }
}

/** What the copy's workspaces are opened with. */
type Opening = ConstructorParameters<typeof CopyWorkspaces>[1];

/** A workspace its names open, whatever its owner's account. */
const NAMES = { isByAccountAlone: (): Promise<boolean> => Promise.resolve(false) };

/** The word of a member whose role is one of the ready ones. */
const wordKept = (member: WorkspaceMember): Promise<RoleWord> => Promise.resolve(wordOfMember([], member));

/** What a test opens the copy's workspaces with: its own parts, and unless it says, nobody in any team and no day kept. */
export function makeOpening(parts: Pick<Opening, 'store' | 'belonging' | 'open'> & Partial<Opening>): Opening {
  const nobody = {
    memberOf: () => Promise.resolve(null),
    wordOf: wordKept,
    members: () => Promise.resolve([]),
    ...NAMES,
  };
  return { visits: new MemoryVisits(), teamOf: () => nobody, ...parts };
}

/** The copy's workspaces in memory, and its mark: its first, and the ones made beside it, oldest first. */
export class MemoryWorkspaces implements Workspaces {
  kept: Workspace | null;
  /** The workspaces made beside the first, oldest first. */
  readonly beside: Workspace[] = [];
  isMarked: boolean;
  /** How many times it was wiped. */
  wipes = 0;
  /** What wiping fails with, when it fails. */
  wipeFailure: Error | null = null;
  /** What deletes the example's rows, kept in other stores. */
  leave: (id: string, gone: ExampleRows) => void = () => undefined;
  /** The history of the settings' changes, in order. */
  readonly log: WorkspaceEntry[] = [];

  /** Holding this workspace (none by default), marked when it holds one. */
  constructor(kept: Workspace | null = null) {
    this.kept = kept;
    this.isMarked = kept !== null;
  }

  /** The workspace held. */
  first(): Promise<Workspace | null> {
    return Promise.resolve(this.kept);
  }

  /** The workspace with this id, the first or one beside it. */
  byId(id: string): Promise<Workspace | null> {
    return Promise.resolve([this.kept, ...this.beside].find((held) => held?.id === id) ?? null);
  }

  /** The draft kept beside the first, with the next id, at this address or one made from its name. */
  async keepBeside(draft: WorkspaceDraft, given: string | null): Promise<Workspace> {
    const address = given ?? freeAddress(addressChoice(draft.name), this.#addresses());
    if (!(await this.isAddressFree(address))) throw new AddressTakenError();
    const made = { id: `made-${String(this.beside.length + 1)}`, address, ...draft };
    this.beside.push(made);
    return made;
  }

  /** Whether none held has this address. */
  isAddressFree(address: string): Promise<boolean> {
    return Promise.resolve(!this.#addresses().has(address));
  }

  /** Whether any is held, the first or one beside it. */
  holdsAny(): Promise<boolean> {
    return Promise.resolve(this.kept !== null || this.beside.length > 0);
  }

  /** Whether none is held but this one. */
  isOnly(id: string): Promise<boolean> {
    return Promise.resolve([this.kept, ...this.beside].every((held) => held === null || held.id === id));
  }

  /** Whether the copy is marked. */
  hadOne(): Promise<boolean> {
    return Promise.resolve(this.isMarked);
  }

  /** The draft kept as the first, with the next id, unless any workspace is held, the first or one beside it. */
  async keepFirst(draft: WorkspaceDraft, given: string | null = null): Promise<Workspace | null> {
    if (await this.holdsAny()) return null;
    const address = given ?? freeAddress(addressChoice(draft.name), new Set());
    this.kept = { id: 'workspace-2', address, ...draft };
    this.isMarked = true;
    return this.kept;
  }

  /** The team kept in place of the one held. */
  keepTeam(id: string, team: TeamToml): Promise<void> {
    return this.#change(id, { team });
  }

  /** The day the demo was caught up to kept. */
  keepCaughtUp(id: string, day: string): Promise<void> {
    return this.#change(id, { caughtUpTo: day });
  }

  /** The owner kept in lower case, unless the workspace has one. */
  async keepOwner(id: string, email: string): Promise<boolean> {
    if ((await this.byId(id))?.settings.owner !== undefined) return false;
    await this.#change(id, { owner: email.toLowerCase() });
    return true;
  }

  /** The workspace kept as it is, unless another has its address, and the entry in its history, the example's rows it names gone. */
  keepChange(workspace: Workspace, entry: WorkspaceEntry): Promise<void> {
    const others = [this.kept, ...this.beside].filter((held) => held?.id !== workspace.id);
    if (others.some((held) => held?.address === workspace.address)) return Promise.reject(new AddressTakenError());
    if (!this.#replaced(workspace)) return Promise.reject(new RangeError(`no workspace ${workspace.id}`));
    if (entry.gone !== undefined) this.leave(workspace.id, entry.gone);
    this.log.push(entry);
    return Promise.resolve();
  }

  /** The tracker's project with this key read by the first workspace too, and the entry in its history. */
  async readToo(key: string, entry: WorkspaceEntry): Promise<void> {
    const { id = '', settings } = this.kept ?? {};
    const { tracker } = settings ?? {};
    if (tracker === undefined) throw new RangeError(`no workspace ${id}`);
    const { projects } = tracker;
    await this.#change(id, { tracker: { ...tracker, projects: projects === 'all' ? projects : [...projects, key] } });
    this.log.push(entry);
  }

  /** The workspace with this id held no more, the first or one beside it; the others and the mark stay. */
  wipe(id: string): Promise<void> {
    if (this.wipeFailure !== null) return Promise.reject(this.wipeFailure);
    const at = this.beside.findIndex((one) => one.id === id);
    if (this.kept?.id !== id && at < 0) return Promise.reject(new RangeError(`no workspace ${id}`));
    if (at >= 0) this.beside.splice(at, 1);
    else this.kept = null;
    this.wipes += 1;
    return Promise.resolve();
  }

  /** The addresses of every workspace held. */
  #addresses(): Set<string> {
    return new Set([this.kept, ...this.beside].flatMap((held) => (held === null ? [] : [held.address])));
  }

  /** The settings of the workspace with this id changed, the first or one beside it. */
  async #change(id: string, settings: Partial<Workspace['settings']>): Promise<void> {
    const held = await this.byId(id);
    if (held === null) throw new RangeError(`no workspace ${id}`);
    this.#replaced({ ...held, settings: { ...held.settings, ...settings } });
  }

  /** The workspace with the same id, the first or one beside it, replaced by this one: false when there is none. */
  #replaced(workspace: Workspace): boolean {
    if (this.kept?.id === workspace.id) {
      this.kept = workspace;
      return true;
    }
    const at = this.beside.findIndex((one) => one.id === workspace.id);
    if (at >= 0) this.beside[at] = workspace;
    return at >= 0;
  }
}

/** The workspaces each person belongs to, in memory, by email: nobody belongs anywhere until a test says so. */
export class MemoryBelonging implements Belonging {
  /** Each email's workspaces, the own first first. */
  readonly theirs = new Map<string, string[]>();

  /** Every workspace the person belongs to. */
  allOf(email: string): Promise<string[]> {
    return Promise.resolve([...(this.theirs.get(email.toLowerCase()) ?? [])]);
  }
}

/** A task copy in memory: how many times it was dropped. */
export class MemoryFolders implements WorkspaceFiles {
  drops = 0;

  /** The task copy is gone. */
  dropTasks(): Promise<void> {
    this.drops += 1;
    return Promise.resolve();
  }
}
