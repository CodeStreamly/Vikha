// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Changing what a project is called in Vikha: its name, its code and the names it had, each change kept with who, when
 * and why, and put back from its history.
 */
import type { ProjectChange } from '@vikha/domain';
import { changedProject, pickedOut, type NamingAsked } from '../domain/changingProjects.ts';
import { knownWith, projectShown, type ProjectShown } from '../domain/projects.ts';
import { isProjectReached } from '../domain/seen.ts';
import { NotFoundError, type Books, type OpenedAmong } from './money.ts';
import type { ProjectsStore } from './ports.ts';

/** What changing a project needs: the projects kept, the plan they are drawn on, and the clock. */
interface ProjectBooks extends Omit<Books, 'payments'> {
  readonly store: ProjectsStore;
}

/** What the projects are called. */
export class ProjectsService {
  readonly #books: ProjectBooks;

  /** A service over these books. */
  constructor(books: ProjectBooks) {
    this.#books = books;
  }

  /**
   * Change what the project is called, or put back what it was before a line of its history, as a new line.
   *
   * @remarks
   * A project the plan knows by its name alone gets its own row here, so its id stays from now on.
   *
   * @throws NotFoundError (also for a project its person does not see), RefusedError or ConflictError (its message
   * goes to the form).
   */
  async change(opened: OpenedAmong, asked: NamingAsked, change: ProjectChange): Promise<ProjectShown> {
    if (!isProjectReached(opened.projects, opened.id)) throw new NotFoundError(opened.id);
    const { store, plans, clock } = this.#books;
    const { plan } = await plans.last();
    if (!plan.projects.some(({ id }) => id === opened.id)) throw new NotFoundError(opened.id);
    const people = new Set(plan.people.map(({ id }) => id));
    const at = { change, people, projects: opened.projects, today: clock.today(), at: clock.minute() };
    const saved = await plans.rebuiltAfter((keptUnder) =>
      store.change(opened, (known) =>
        changedProject(pickedOut(knownWith(known, plan.projects), opened.id), asked, { ...at, keptUnder }),
      ),
    );
    return projectShown(saved);
  }
}
