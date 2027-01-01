// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The lists the tasks of a workspace stand in, as held at one moment, and which of its priorities each project chose. */
import {
  prioritiesThere,
  USUAL_PRIORITIES,
  USUAL_WORK,
  type PriorityChoice,
  type WorkLists,
  type WorkPriorities,
} from '@vikha/domain';

/** The statuses, types and priorities of a workspace's tasks. */
export interface RankedWork extends WorkLists, WorkPriorities {}

/** The lists with what each project chose of the priorities, by its id; one that is not there works with all of them. */
export interface KeptWork extends RankedWork {
  readonly choices: ReadonlyMap<string, PriorityChoice>;
}

/** The lists of a workspace nobody changed. */
export const USUAL_KEPT: KeptWork = { ...USUAL_WORK, ...USUAL_PRIORITIES, choices: new Map() };

/** The choices as a task's project is looked for among them: no choice is of no project. */
interface Choices {
  readonly choices: ReadonlyMap<string | null, PriorityChoice>;
}

/** What the project chose of the priorities; undefined for one that works with all of them, and for no project. */
export function choiceOf({ choices }: Choices, project: string | null): PriorityChoice | undefined {
  return choices.get(project);
}

/** The priorities the project works with, and the one its new tasks get; of no project, the workspace's. */
export function prioritiesIn(work: KeptWork, project: string | null): WorkPriorities {
  return prioritiesThere(work, choiceOf(work, project));
}

/** The lists as they are told: a project says itself what it chose. */
export function listsOf({ statuses, types, priorities, priority }: KeptWork): RankedWork {
  return { statuses, types, priorities, priority };
}
