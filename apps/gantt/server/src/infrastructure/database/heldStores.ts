// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The stores of a workspace that hold what they read: the records that pile up as a company works. */
import type { Kysely } from 'kysely';
import type { WorkspaceFiles } from '../../application/ports.ts';
import { DbCosts } from './costs.ts';
import { DbDecisions } from './decisions.ts';
import { DbPayments } from './payments.ts';
import { scopeFor } from './queries.ts';
import type { Database } from './schema.ts';
import { DbTasks } from './tasks.ts';
import { noTasksHeld } from './tasksRead.ts';
import { DbTimeOff } from './timeOff.ts';
import { DbWork } from './work.ts';

/** What one workspace keeps in Vikha and this server holds. */
export interface HeldStores {
  readonly ownTasks: DbTasks;
  /** The lists the tasks stand in, over the same tasks held. */
  readonly work: DbWork;
  readonly payments: DbPayments;
  readonly costs: DbCosts;
  readonly timeOff: DbTimeOff;
  readonly decisions: DbDecisions;
}

/** The stores of each of the copy's workspaces, one set a workspace. */
interface StoresHeld {
  /** Those of the workspace with this id, the same for all who ask. */
  readonly of: (workspace: string | null) => HeldStores;
  /** Let go of all that is held of the workspace with this id. */
  readonly forget: (workspace: string) => void;
}

/**
 * The stores of each of the copy's workspaces: what is made anew around a workspace whose settings change goes on with
 * what was read of its records before.
 */
export function heldStoresOver(db: Kysely<Database>): StoresHeld {
  const kept = new Map<string | null, HeldStores>();
  const of = (workspace: string | null): HeldStores => {
    const scope = scopeFor(workspace);
    const tasks = noTasksHeld();
    const stores = kept.get(workspace) ?? {
      ...{ ownTasks: new DbTasks(db, scope, tasks), work: new DbWork(db, scope, tasks) },
      payments: new DbPayments(db, scope),
      ...{ costs: new DbCosts(db, scope), timeOff: new DbTimeOff(db, scope) },
      decisions: new DbDecisions(db, scope),
    };
    kept.set(workspace, stores);
    return stores;
  };
  return { of, forget: (workspace) => void kept.delete(workspace) };
}

/** These files, and with those of a workspace that is no more what this server holds of its records. */
export function forgottenWith(files: WorkspaceFiles, stores: Pick<StoresHeld, 'forget'>): WorkspaceFiles {
  const dropTasks = (id: string): Promise<void> => {
    stores.forget(id);
    return files.dropTasks(id);
  };
  return { dropTasks };
}
