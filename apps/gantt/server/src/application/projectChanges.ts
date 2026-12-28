// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Making a project in Vikha itself, and changing one: its name, its code and the names it had, and an own one's days,
 * each change kept with who, when and why, and put back from its history.
 */
import type { GanttPlan, ProjectChange } from '@vikha/domain';
import { changedProject, pickedOut, type ChangedProject, type NamingAsked } from '../domain/changingProjects.ts';
import { madeProject, type ProjectAsked, type ProjectMade } from '../domain/makingProjects.ts';
import { startsBeside, type StartHeld } from '../domain/projectKeys.ts';
import { knownWith } from '../domain/projects.ts';
import { projectShown, type ProjectShown } from '../domain/projectShown.ts';
import { isProjectReached } from '../domain/seen.ts';
import type { KeysBeside } from '../domain/taskNumbers.ts';
import type { Asker } from './author.ts';
import type { Led } from './leading.ts';
import { NotFoundError, type Books, type OpenedAmong } from './money.ts';
import type { ProjectsStore } from './ports.ts';

/** What changing a project needs: the projects kept, the plan they are drawn on, the clock, and what keys are made beside. */
interface ProjectBooks extends Omit<Books, 'payments'> {
  readonly store: ProjectsStore;
  readonly keys: () => Promise<KeysBeside>;
}

/** What the keys of the plan's tasks start with, and those of the tracker's projects chosen. */
function startsDrawn({ items }: GanttPlan, { tracker }: KeysBeside): StartHeld[] {
  return startsBeside(tracker, items);
}

/** The project changed, its line in the history starting with these words. */
function led({ project, step }: ChangedProject, lead: string): ChangedProject {
  return { project, step: { ...step, summary: `${lead}${step.summary}` } };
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
  async change(
    opened: OpenedAmong,
    asked: NamingAsked,
    { lead = '', ...change }: Led<ProjectChange>,
  ): Promise<ProjectShown> {
    if (!isProjectReached(opened.projects, opened.id)) throw new NotFoundError(opened.id);
    const { store, plans, clock } = this.#books;
    const { plan } = await plans.last();
    if (!plan.projects.some(({ id }) => id === opened.id)) throw new NotFoundError(opened.id);
    const people = new Set(plan.people.map(({ id }) => id));
    const drawn = startsDrawn(plan, await this.#books.keys());
    const at = { change, people, projects: opened.projects, today: clock.today(), at: clock.minute() };
    const saved = await plans.rebuiltAfter((keptUnder) =>
      store.change(opened, (known, ours) =>
        led(
          changedProject(pickedOut(knownWith(known, plan.projects), opened.id), asked, {
            ...{ ...at, keptUnder },
            starts: [...ours, ...drawn],
          }),
          lead,
        ),
      ),
    );
    return projectShown(saved);
  }

  /**
   * Make a project in Vikha itself, with no project of a tracker behind it; one who sees only chosen projects sees it
   * among them from now on, and nobody else's access changes.
   *
   * @throws RefusedError (its message goes to the form).
   */
  async add(
    { access, email }: Asker,
    asked: ProjectAsked,
    { lead = '', ...change }: Led<ProjectMade>,
  ): Promise<ProjectShown> {
    const { store, plans, clock } = this.#books;
    const { plan } = await plans.last();
    const people = new Set(plan.people.map(({ id }) => id));
    const beside = await this.#books.keys();
    const at = { change, people, projects: access.projects, address: beside.address, at: clock.minute() };
    const drawn = startsDrawn(plan, beside);
    const maker = access.projects === 'all' ? null : (email?.toLowerCase() ?? null);
    const saved = await plans.rebuiltAfter((keptUnder) =>
      store.add((known, ours) => {
        const starts = [...ours, ...drawn];
        return led(madeProject(knownWith(known, plan.projects), asked, { ...at, keptUnder, starts }), lead);
      }, maker),
    );
    return projectShown(saved);
  }
}
