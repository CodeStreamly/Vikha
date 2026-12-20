// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The copy's workspaces in memory, its mark and the history of their settings, for the copy over memory (`copying.ts`). */
import type { Workspaces } from '../src/application/ports.ts';
import type { WorkspaceEntry } from '../src/application/workspacePorts.ts';
import type { TeamToml } from '../src/domain/team.ts';
import type { Workspace, WorkspaceDraft } from '../src/domain/workspace.ts';

/** The copy's workspaces in memory, and its mark. */
export class MemoryWorkspaces implements Workspaces {
  kept: Workspace | null;
  isMarked: boolean;
  /** How many times it was wiped. */
  wipes = 0;
  /** What wiping fails with, when it fails. */
  wipeFailure: Error | null = null;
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

  /** The workspace held, when it has this id. */
  byId(id: string): Promise<Workspace | null> {
    return Promise.resolve(this.kept?.id === id ? this.kept : null);
  }

  /** Whether the copy is marked. */
  hadOne(): Promise<boolean> {
    return Promise.resolve(this.isMarked);
  }

  /** The draft kept, with the next id, unless one is held. */
  keepFirst(draft: WorkspaceDraft): Promise<Workspace | null> {
    if (this.kept !== null) return Promise.resolve(null);
    this.kept = { id: 'workspace-2', ...draft };
    this.isMarked = true;
    return Promise.resolve(this.kept);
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
    if (this.kept?.settings.owner !== undefined) return false;
    await this.#change(id, { owner: email.toLowerCase() });
    return true;
  }

  /** The workspace kept as it is, and the entry in its history. */
  keepChange(workspace: Workspace, entry: WorkspaceEntry): Promise<void> {
    if (this.kept?.id !== workspace.id) return Promise.reject(new RangeError(`no workspace ${workspace.id}`));
    this.kept = workspace;
    this.log.push(entry);
    return Promise.resolve();
  }

  /** Nothing held any more when the held workspace has this id; the mark stays. */
  wipe(id: string): Promise<void> {
    if (this.wipeFailure !== null) return Promise.reject(this.wipeFailure);
    if (this.kept?.id !== id) return Promise.reject(new RangeError(`no workspace ${id}`));
    this.kept = null;
    this.wipes += 1;
    return Promise.resolve();
  }

  /** The held workspace's settings changed, when it has this id. */
  #change(id: string, settings: Partial<Workspace['settings']>): Promise<void> {
    if (this.kept?.id !== id) return Promise.reject(new RangeError(`no workspace ${id}`));
    this.kept = { ...this.kept, settings: { ...this.kept.settings, ...settings } };
    return Promise.resolve();
  }
}
