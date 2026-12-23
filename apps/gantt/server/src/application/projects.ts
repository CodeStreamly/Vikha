// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The projects the workspace knows, learned from its tasks: a renamed one is kept under its id with its former name, and
 * one named by its name alone once a former name of another gives its id.
 */
import type { IsoDate } from '@vikha/domain';
import { recognized, withNamedAlone, type KnownProject } from '../domain/projects.ts';
import { projectsSeen } from '../domain/sourcedProjects.ts';
import type { SourcedTask } from '../domain/tasks.ts';
import type { ProjectsStore } from './ports.ts';

/** The projects known once these tasks were read on this day; written only when the tasks tell something new. */
export async function projectsLearned(
  store: ProjectsStore,
  tasks: readonly SourcedTask[],
  today: IsoDate,
): Promise<readonly KnownProject[]> {
  const seen = projectsSeen(tasks);
  const learn = (known: readonly KnownProject[]): readonly KnownProject[] =>
    withNamedAlone(recognized(known, seen, today), tasks);
  const kept = await store.all();
  const isSame = learn(kept).every((project) => kept.includes(project));
  return isSame ? kept : await store.keep(learn);
}
