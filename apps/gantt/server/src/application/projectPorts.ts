// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What the use cases of projects need from outside: the projects a workspace knows, with their names and their log. */
import type { ChangedProject } from '../domain/changingProjects.ts';
import type { KnownProject } from '../domain/projects.ts';
import type { Opened } from './paymentPorts.ts';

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
   * @throws ConflictError when its history grew since the change was opened; whatever `change` throws, nothing kept.
   */
  change(opened: Opened, change: (known: readonly KnownProject[]) => ChangedProject): Promise<KnownProject>;
  /**
   * Keep the project `make` makes beside those kept, read again after any other change, with the first line of its
   * history, and open it to its maker (null: to nobody), in one transaction.
   *
   * @remarks
   * The maker is known by their email in lower case; one who sees every project needs nothing opened.
   *
   * @throws whatever `make` throws, nothing kept.
   */
  add(make: (known: readonly KnownProject[]) => ChangedProject, maker: string | null): Promise<KnownProject>;
}
