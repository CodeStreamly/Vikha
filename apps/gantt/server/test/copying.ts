// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The copy's workspace over stores in memory: its workspaces and mark, the seed and task copy, and parts built over
 * the fixtures' tasks and payments, so the use cases run as the server runs them.
 *
 * @remarks
 * The seed here is the fixtures' (Dana and Pat of Acme, their payments); the task copy holds the fixtures' items once
 * seeded and nothing before. Pinned by `test/smoke/copyFactories.test.ts`.
 */
import { CostsService, PaymentsService } from '../src/application/money.ts';
import type { WorkspaceMember } from '@vikha/domain';
import type { MemberChange, MembersStore, TaskSource, WorkspaceFiles, Workspaces } from '../src/application/ports.ts';
import { PlanService } from '../src/application/refresh.ts';
import { CopyWorkspace, type Parts } from '../src/application/workspace.ts';
import type { Newcomer } from '../src/domain/demo.ts';
import type { RawPaymentsDoc } from '../src/domain/raw.ts';
import { teamFrom, type TeamToml } from '../src/domain/team.ts';
import type { Workspace, WorkspaceDraft } from '../src/domain/workspace.ts';
import { CLOCK, MemoryCosts, MemoryPayments, paymentsDoc, sourcedTasks, teamFile } from './support.ts';
import { makeWorkspaceDraft, makeWorkspaceSettings } from './workspaces.ts';

/** The fixtures' team as its file is written: Dana (dev-1, with her email) and Pat (pm-1, with none). */
export function makeSeedTeam(): TeamToml {
  return teamFile().document();
}

/** Pat, coming into an empty copy, with no email in the seed's team. */
export function makeNewcomer(over: Partial<Newcomer> = {}): Newcomer {
  return { id: 'person-7', email: 'pat@acme.example', name: 'Pat Lee', ...over };
}

/** A workspace drafted from the environment, kept: Acme's, with the fixtures' team and no owner yet. */
export function makeKeptWorkspace(over: Partial<WorkspaceDraft> = {}): Workspace {
  return {
    id: 'workspace-1',
    ...makeWorkspaceDraft({ settings: makeWorkspaceSettings({ team: makeSeedTeam() }) }),
    ...over,
  };
}

/** The copy's workspaces in memory, and its mark. */
class MemoryWorkspaces implements Workspaces {
  kept: Workspace | null;
  isMarked: boolean;
  /** How many times it was wiped. */
  wipes = 0;
  /** What wiping fails with, when it fails. */
  wipeFailure: Error | null = null;

  /** Holding this workspace (none by default), marked when it holds one. */
  constructor(kept: Workspace | null = null) {
    this.kept = kept;
    this.isMarked = kept !== null;
  }

  /** The workspace held. */
  first(): Promise<Workspace | null> {
    return Promise.resolve(this.kept);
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

  /** The owner kept in lower case, unless the workspace has one. */
  async keepOwner(id: string, email: string): Promise<boolean> {
    if (this.kept?.settings.owner !== undefined) return false;
    await this.#change(id, { owner: email.toLowerCase() });
    return true;
  }

  /** Nothing held any more; the mark stays. */
  wipe(): Promise<void> {
    if (this.wipeFailure !== null) return Promise.reject(this.wipeFailure);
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

/** The seed (the fixtures') and a task copy in memory: seeded or not. */
class MemoryFolders implements WorkspaceFiles {
  hasTasks = false;
  /** What copying the seed's tasks fails with, when it fails. */
  failure: Error | null = null;

  /** The fixtures' team. */
  seedTeam(): Promise<TeamToml> {
    return Promise.resolve(makeSeedTeam());
  }

  /** The fixtures' payments. */
  seedPayments(): Promise<RawPaymentsDoc> {
    return Promise.resolve(paymentsDoc());
  }

  /** The task copy holds the seed's tasks, unless copying them fails. */
  seedTasks(): Promise<void> {
    if (this.failure !== null) return Promise.reject(this.failure);
    this.hasTasks = true;
    return Promise.resolve();
  }

  /** The task copy is gone. */
  dropTasks(): Promise<void> {
    this.hasTasks = false;
    return Promise.resolve();
  }
}

/** The fixtures' tasks while the folders hold them, else none; never pulled from anywhere. */
function tasksIn(folders: MemoryFolders): TaskSource {
  return {
    pull: () => Promise.reject(new Error('No tracker account')),
    tasks: () => Promise.resolve(folders.hasTasks ? sourcedTasks() : []),
    pulledAt: () => Promise.resolve(folders.hasTasks ? '2026-12-03T19:40' : ''),
  };
}

/** A copy over memory: its store, folders, payments, the lines it logged, and the copy itself. */
export interface MemoryCopy {
  readonly copy: CopyWorkspace;
  readonly store: MemoryWorkspaces;
  readonly folders: MemoryFolders;
  readonly payments: MemoryPayments;
  readonly said: string[];
}

/** The copy opened over memory, holding the store's workspace (none by default). */
export async function openCopy(store = new MemoryWorkspaces()): Promise<MemoryCopy> {
  const [folders, payments] = [new MemoryFolders(), new MemoryPayments()];
  const said: string[] = [];
  const partsOf = (workspace: Workspace | null): Promise<Parts> => {
    const team = { read: () => Promise.resolve(teamFrom(workspace?.settings.team ?? {})) };
    const zone = workspace === null ? 'UTC' : teamFrom(workspace.settings.team ?? {}).timezone;
    const clock = { today: () => `today in ${zone}`, minute: () => `now in ${zone}` };
    const plans = new PlanService({ tasks: tasksIn(folders), team, payments, clock: CLOCK });
    const books = { payments, plans, clock: CLOCK };
    const [money, costs] = [new PaymentsService(books), new CostsService(new MemoryCosts(), books)];
    return Promise.resolve({ plans, money, costs, team, isTrackerSet: false, zone, clock });
  };
  const say = (line: string): void => {
    said.push(line);
  };
  const copy = await CopyWorkspace.open({ store, files: folders, partsOf, say }, await store.first());
  return { copy, store, folders, payments, said };
}

/** The copy holding a kept workspace with the fixtures' team, which no one owns yet. */
export function openKeptCopy(over: Partial<WorkspaceDraft> = {}): Promise<MemoryCopy> {
  return openCopy(new MemoryWorkspaces(makeKeptWorkspace(over)));
}

/** The members kept in memory, per workspace, with every change in order. */
export class MemoryMembers implements MembersStore {
  readonly changes: (MemberChange & { readonly workspace: string })[] = [];

  /** The workspace's last change per email. */
  kept(workspace: string): Promise<WorkspaceMember[]> {
    const last = new Map<string, WorkspaceMember>();
    for (const change of this.changes) if (change.workspace === workspace) last.set(change.member.email, change.member);
    return Promise.resolve([...last.values()]);
  }

  /** Keep the change. */
  keep(workspace: string, change: MemberChange): Promise<void> {
    this.changes.push({ workspace, ...change });
    return Promise.resolve();
  }
}
