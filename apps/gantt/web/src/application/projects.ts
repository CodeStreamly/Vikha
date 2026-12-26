// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Changing what a project is called: the save of the project's window (GanttApp's onProjectSave).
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

/** Where what the projects are called is kept. */
export interface ProjectsStore {
  /** Keep the project's name, code and former names, or put back what a step changed; resolves to it as kept, rejects with the reason to show. */
  rename(id: string, project: WindowProject, change: WindowProjectChange): Promise<Partial<GanttProject>>;
}

/**
 * Keep what the window changed; resolves to the whole project, which GanttApp puts in place of the one it held.
 *
 * @knownIssue scope - who may change the settings is offered a new project while assigning a payment, which Vikha does
 * not keep yet: it is refused with its reason (#136)
 */
export async function saveProject(
  store: ProjectsStore,
  project: WindowProject,
  change: WindowProjectChange,
): Promise<WindowProject & { readonly id: string }> {
  const { id } = project;
  if (id === null) throw new Error('A project of its own is not kept in Vikha yet: make it in the tracker');
  return { ...project, ...(await store.rename(id, project, change)), id };
}
