// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Making a project, in Vikha itself or of one of the tracker's, and changing one: its name, its code and the names it
 * had, and an own one's days, each change kept with who, when and why, and put back from its history.
 *
 * @security whoever makes a project or changes what one is called - one they do not see is not found, and one they made
 * is opened to them alone
 */
import type { GanttPlan } from '@vikha/domain';
import { changedProject, pickedOut, type NamingAsked } from '../domain/changingProjects.ts';
import { madeProject, type AnyMaking, type ProjectAsked, type ProjectMade } from '../domain/makingProjects.ts';
import { pickedProject, type Picked } from '../domain/pickedProjects.ts';
import { startsBeside, type StartHeld } from '../domain/projectKeys.ts';
import { mayName, NamingRefusedError } from '../domain/naming.ts';
import { knownWith, type KnownProject } from '../domain/projects.ts';
import { projectShown, type ProjectShown } from '../domain/projectShown.ts';
import type { KeysBeside } from '../domain/taskNumbers.ts';
import type { Asker, Saver, SavingAsker } from './author.ts';
import { NotFoundError, type Books, type OpenedAmong } from './money.ts';
import type { ProjectsStore } from './ports.ts';
import type { ProjectPicking } from './projectPorts.ts';

/** What changing a project needs: the projects kept, the plan they are drawn on, the clock, and what keys are made beside. */
interface ProjectBooks extends Omit<Books, 'payments'> {
  readonly store: ProjectsStore;
  readonly keys: () => Promise<KeysBeside>;
}

/** What the keys of the plan's tasks start with, and those of the tracker's projects chosen. */
function startsDrawn({ items }: GanttPlan, { tracker }: KeysBeside): StartHeld[] {
  return startsBeside(tracker, items);
}

/** The plan a project is made beside, and what it is made with but what the stores keep. */
interface Making {
  readonly plan: GanttPlan;
  readonly at: Omit<AnyMaking, 'keptUnder' | 'starts'>;
}

/** Whom a project made is opened to, by their email; null for one who sees every project already. */
function makerOf({ rights, email }: Asker): string | null {
  return rights.may('plan', 'see', null) ? null : (email?.toLowerCase() ?? null);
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
   * @throws NotFoundError (also for a project its person does not see), NamingRefusedError, RefusedError or ConflictError (its message
   * goes to the form).
   */
  async change(opened: OpenedAmong, asked: NamingAsked, change: ProjectMade): Promise<ProjectShown> {
    if (!opened.rights.sees(opened.id)) throw new NotFoundError(opened.id);
    if (!mayName(opened.rights, opened.id)) throw new NamingRefusedError();
    const { store, plans, clock } = this.#books;
    const { plan } = await plans.last();
    if (!plan.projects.some(({ id }) => id === opened.id)) throw new NotFoundError(opened.id);
    const people = new Set(plan.people.map(({ id }) => id));
    const drawn = startsDrawn(plan, await this.#books.keys());
    const at = { change, people, rights: opened.rights, today: clock.today(), at: clock.minute() };
    const saved = await plans.rebuiltAfterNaming(
      (keptUnder) =>
        store.change(opened, (known, ours) =>
          changedProject(pickedOut(knownWith(known, plan.projects), opened.id), asked, {
            ...{ ...at, keptUnder },
            starts: [...ours, ...drawn],
          }),
        ),
      opened.heldStill,
    );
    return projectShown(saved);
  }

  /** The projects the workspace knows, each with its sources. */
  known(): Promise<readonly KnownProject[]> {
    return this.#books.store.all();
  }

  /**
   * Make a project in Vikha itself, with no project of a tracker behind it; one whose right to the plan does not reach
   * every project sees it among theirs from now on, and nobody else's access changes.
   *
   * @throws RefusedError (its message goes to the form).
   */
  async add(asker: SavingAsker, asked: ProjectAsked, change: ProjectMade): Promise<ProjectShown> {
    const { plan, at } = await this.#making(asker, change);
    const beside = await this.#books.keys();
    const drawn = startsDrawn(plan, beside);
    return this.#shown(asker, (store, keptUnder) =>
      store.add((known, ours) => {
        const making = { ...at, address: beside.address, keptUnder, starts: [...ours, ...drawn] };
        return madeProject(knownWith(known, plan.projects), asked, making);
      }, makerOf(asker)),
    );
  }

  /**
   * Make a project of the tracker's one found, read from now on with its tasks; opened to its maker as `add` does.
   *
   * @throws TrackerProjectTakenError when it is taken; RefusedError (its message goes to the form).
   */
  async pick(asker: SavingAsker, picked: Picked, change: ProjectMade): Promise<ProjectShown> {
    const made = await this.#making(asker, change);
    const make = (keptUnder: ReadonlySet<string>): ProjectPicking => {
      return (known, starts, chosen) =>
        pickedProject(knownWith(known, made.plan.projects), picked, { ...made.at, keptUnder, starts, chosen });
    };
    const { key } = picked.found;
    const summary = `The tracker’s project ${key} is read too: a project was made together with it`;
    const entry = { by: asker.email?.toLowerCase() ?? change.by, comment: change.comment, summary };
    return this.#shown(asker, (store, keptUnder) => store.pick(make(keptUnder), { maker: makerOf(asker), key, entry }));
  }

  /** The project this keeps, the names records are kept under told to it, as it is shown once the plan is built again. */
  async #shown(
    { heldStill }: Saver,
    save: (store: ProjectsStore, keptUnder: ReadonlySet<string>) => Promise<KnownProject>,
  ): Promise<ProjectShown> {
    const { store, plans } = this.#books;
    return projectShown(await plans.rebuiltAfterNaming((keptUnder) => save(store, keptUnder), heldStill));
  }

  /** The plan a project is made beside, and what it is made with whatever is behind it. */
  async #making({ rights }: Asker, change: ProjectMade): Promise<Making> {
    const { plan } = await this.#books.plans.last();
    const people = new Set(plan.people.map(({ id }) => id));
    return { plan, at: { change, people, rights, at: this.#books.clock.minute() } };
  }
}
