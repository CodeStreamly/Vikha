// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What the use cases of projects need from outside: the projects a workspace knows, with their names and their log. */
import type { TrackerProjects } from '@vikha/domain';
import type { ChangedProject } from '../domain/changingProjects.ts';
import type { StartHeld } from '../domain/projectKeys.ts';
import type { KnownProject } from '../domain/projects.ts';
import type { Opened } from './paymentPorts.ts';
import type { WorkspaceEntry } from './workspacePorts.ts';

/** What makes a project, or changes one, of those kept and of what the keys of the workspace's own tasks start with. */
export type ProjectWriting = (known: readonly KnownProject[], starts: readonly StartHeld[]) => ChangedProject;

/** What makes a project of the tracker's, of the same and of the tracker's projects the workspace reads as kept. */
export type ProjectPicking = (...kept: [...Parameters<ProjectWriting>, TrackerProjects]) => ChangedProject;

/** What is kept beside a project made of the tracker's: whom it is opened to, the key read from now on, its line. */
export interface PickedBeside {
  readonly maker: string | null;
  readonly key: string;
  /** The line of the settings' own history. */
  readonly entry: WorkspaceEntry;
}

/** The projects the workspace knows, each with the names it had. */
export interface ProjectsStore {
  /** Every one, in the order they were made. */
  all(): Promise<readonly KnownProject[]>;
  /**
   * Keep what `learn` makes of those kept, read again after any other change; returns them all.
   *
   * @remarks
   * One `learn` leaves as it was (the same object) is not written.
   */
  keep(learn: (known: readonly KnownProject[]) => readonly KnownProject[]): Promise<readonly KnownProject[]>;
  /**
   * Keep the project as `change` makes it of those kept, read again after any other change, and add the line to its
   * history, in one transaction; returns it with that line.
   *
   * @remarks
   * A key it newly has numbers its tasks again in the same transaction (`domain/taskNumbers.ts`): each keeps its number
   * where that is free, and every key it had still leads to it.
   *
   * @throws ConflictError when its history grew since the change was opened; whatever `change` throws, nothing kept.
   */
  change(opened: Opened, change: ProjectWriting): Promise<KnownProject>;
  /**
   * Keep the project `make` makes beside those kept, read again after any other change, with the first line of its
   * history, and open it to its maker (null: to nobody), in one transaction.
   *
   * @remarks
   * The maker is known by their email in lower case; one who sees every project needs nothing opened.
   *
   * @throws whatever `make` throws, nothing kept.
   */
  add(make: ProjectWriting, maker: string | null): Promise<KnownProject>;
  /**
   * Keep the project `make` makes of the tracker's as `add` does and, in the same transaction, the tracker's key among
   * the projects the workspace reads, with the line of the settings' history; nothing else of the settings changes.
   *
   * @remarks
   * Two picks of one workspace take turns, so the second is told what the first took.
   *
   * @throws whatever `make` throws, nothing kept; RefusedError in a copy that holds no workspace.
   */
  pick(make: ProjectPicking, beside: PickedBeside): Promise<KnownProject>;
}
