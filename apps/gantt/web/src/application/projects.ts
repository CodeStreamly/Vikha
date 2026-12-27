// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Making a project in Vikha itself and changing one: the save of the project's window (GanttApp's onProjectSave).
 *
 * @remarks
 * A project is known by its id, so its payments and tasks stay on it; what changed and the day the old name stopped are
 * the server's to say.
 */
import type { GanttProject } from '@vikha/domain';
import type { GanttAppProps } from '../../../design-system/index.d.ts';

/** GanttApp's save of the project's window. */
type OnProjectSave = NonNullable<GanttAppProps['onProjectSave']>;

/** The project as the window hands it back, with the history it was opened with when the viewer may read it. */
export type WindowProject = Parameters<OnProjectSave>[0] & { readonly log?: readonly unknown[] };

/** The change as the window sends it: who, why and in words what. */
export type WindowProjectChange = Parameters<OnProjectSave>[1];

/** The project that holds a name: what it is called, and whether it only had that name before. */
export interface NameHolder {
  readonly name: string;
  readonly former: boolean;
}

/** A name refused as another project has it or had it, which GanttApp tells by its `kind` and says at its field. */
export class NameTakenError extends Error {
  readonly kind: 'name-taken';
  /** The name refused, as GanttApp reads it. */
  override readonly name: string;
  /** The project that holds it; null when the viewer does not see that project. */
  readonly holder: NameHolder | null;

  constructor(message: string, name: string, holder: NameHolder | null) {
    super(message);
    this.kind = 'name-taken';
    this.name = name;
    this.holder = holder;
  }
}

/** A step to put back that the project's history does not have, which GanttApp tells by its `kind`: it reads again. */
export class StepGoneError extends Error {
  readonly kind: 'step-gone';
  override readonly name = 'StepGoneError';

  constructor(message: string) {
    super(message);
    this.kind = 'step-gone';
  }
}

/** Where the projects made in Vikha, and what every project is called, are kept. */
export interface ProjectsStore {
  /** Make the project; resolves to it as kept, with its id, rejects with the reason to show. */
  add(project: WindowProject, change: WindowProjectChange): Promise<Partial<GanttProject> & Pick<GanttProject, 'id'>>;
  /** Keep the project's name, code, former names and own days, or put back what a step changed; resolves to it as kept, rejects with the reason to show. */
  rename(id: string, project: WindowProject, change: WindowProjectChange): Promise<Partial<GanttProject>>;
}

/** Why a new project that would read one of the task tracker is not made. */
const ONLY_OWN = 'Vikha makes no project from one of the task tracker yet: choose “In Vikha”';

/**
 * Keep what the window made or changed; resolves to the whole project, which GanttApp puts in place of the one it held.
 *
 * @knownIssue scope - who makes a project is offered to make it from one of the tracker, which Vikha does not do yet
 * (#729): the window says where the tracker's projects are chosen, and nothing is sent
 */
export async function saveProject(
  store: ProjectsStore,
  project: WindowProject,
  change: WindowProjectChange,
): Promise<WindowProject & { readonly id: string }> {
  const { id } = project;
  if (id === null && project.own !== true) throw new Error(ONLY_OWN);
  if (id === null) return { ...project, ...(await store.add(project, change)) };
  return { ...project, ...(await store.rename(id, project, change)), id };
}
