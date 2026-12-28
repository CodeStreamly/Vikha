// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What a workspace alone gives its plan, and the use cases of the tasks it keeps in Vikha, for the composition root. */
import { OwnTasksService } from './ownTasks.ts';
import type { PlanSources } from './planSources.ts';
import type { Clock, OwnTasksStore, ProjectsStore, TaskSource, WorkStore } from './ports.ts';
import type { PlanService } from './refresh.ts';
import { holidaysIn } from '../domain/holidaysSaved.ts';
import type { KeysBeside } from '../domain/taskNumbers.ts';
import { prefixesTaken } from '../domain/taskPrefix.ts';
import type { Workspace } from '../domain/workspace.ts';

/** The stores a plan has only of a workspace: its projects, the statuses and types of its tasks, those kept in Vikha. */
interface OwnStores {
  readonly projects: ProjectsStore;
  readonly work: WorkStore;
  readonly ownTasks: OwnTasksStore;
}

/** What a plan has only of a workspace: what these stores keep, and its public holidays. */
export function ownOf(workspace: Workspace | null, stores: OwnStores): Partial<PlanSources> {
  return workspace === null ? {} : { ...stores, holidays: holidaysIn(workspace.settings.holidays) };
}

/** What the tasks kept in Vikha are saved over: their workspace, the tracker's tasks, the plan and the clock. */
interface Around {
  readonly workspace: Workspace | null;
  readonly tasks: TaskSource;
  readonly plans: PlanService;
  readonly clock: Clock;
}

/** What the keys of a workspace's own tasks are made beside: its address, and the starts its tracker's tasks have. */
export function keysOver({ workspace, tasks }: Pick<Around, 'workspace' | 'tasks'>): () => Promise<KeysBeside> {
  return async () => ({
    address: workspace?.address ?? '',
    tracker: prefixesTaken(await tasks.tasks(), workspace?.settings.tracker.projects),
  });
}

/** The use cases of the workspace's own tasks, whose keys start with what no project of its tracker has. */
export function ownTasksOver(store: OwnTasksStore, { workspace, tasks, plans, clock }: Around): OwnTasksService {
  return new OwnTasksService({ store, plans, clock, keys: keysOver({ workspace, tasks }) });
}
