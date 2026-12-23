// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Test data of the projects a workspace knows: a known project, one the tasks name, the store in memory, and the
 * fixtures' tasks from a tracker that gives their project an id and may rename it.
 *
 * @remarks
 * The defaults are pinned by `test/smoke/projectFactories.test.ts`.
 */
import type { ProjectAction, ProjectChange } from '@vikha/domain';
import { CostsService } from '../src/application/costs.ts';
import { PaymentsService } from '../src/application/money.ts';
import { ProjectsService } from '../src/application/projectChanges.ts';
import type { Opened, ProjectsStore } from '../src/application/ports.ts';
import { PlanService } from '../src/application/refresh.ts';
import type { ChangedProject } from '../src/domain/changingProjects.ts';
import { unchangedSince } from '../src/domain/conflict.ts';
import type { KnownProject, ProjectStep, SeenProject } from '../src/domain/projects.ts';
import type { SourcedTask } from '../src/domain/tasks.ts';
import { makePlanSources } from './moneyServices.ts';
import { CLOCK, loadedPayments, MemoryCosts, sourcedTasks, type MemoryPayments } from './support.ts';

/** «Acme — Website», known by the source's id `t-1`, which had no other name. */
export function makeKnown(over: Partial<KnownProject> = {}): KnownProject {
  const name = 'Acme — Website';
  return { id: 'acmewebsite', name, sources: [{ id: 't-1', name }], formerNames: [], ...over };
}

/** «Lumen Works», known by the source's id `t-2`, coded `LW` and called «Lumen» till 1 Nov 2026. */
export function makeLumen(over: Partial<KnownProject> = {}): KnownProject {
  const formerNames = [{ name: 'Lumen', until: '2026-11-01' }];
  const named = { name: 'Lumen Works', code: 'LW', formerNames, ...over };
  return makeKnown({ id: 'lumenworks', sources: [{ id: 't-2', name: 'Lumen Works' }], ...named });
}

/** A change of what a project is called by pm-1 with its reason; any of it may be given. */
export function makeProjectChange(
  action: ProjectAction = 'project.edit',
  over: Partial<ProjectChange> = {},
): ProjectChange {
  return { action, by: 'pm-1', comment: 'the client asked', summary: 'told by the page', ...over };
}

/** The line that says the website was called «Acme Draft» till this change; any of it may be given. */
export function makeProjectStep(over: Partial<ProjectStep> = {}): ProjectStep {
  const before = { name: 'Acme Draft', code: null, formerNames: [] };
  return { ...makeProjectChange(), at: '2026-12-03T14:05', before, ...over };
}

/** «Acme — Website» as the tasks name it by the source's id `t-1`, read with no other name. */
export function makeSeen(over: Partial<SeenProject> = {}): SeenProject {
  return { id: 't-1', name: 'Acme — Website', earlier: [], ...over };
}

/** The fixtures' tasks with the source's id `t-1` for their project, called this now and as each was read. */
export function originTasks(name: string, readAs = 'Acme — Website'): SourcedTask[] {
  return sourcedTasks().map((task) =>
    task.project === null ? task : { ...task, project: name, origin: { id: 't-1', readAs } },
  );
}

/** The projects known in memory, and how many times they were written. */
export class MemoryProjects implements ProjectsStore {
  known: readonly KnownProject[];
  writes = 0;

  /** The store holding these. */
  constructor(known: readonly KnownProject[] = []) {
    this.known = known;
  }

  /** Every one. */
  all(): Promise<readonly KnownProject[]> {
    return Promise.resolve(this.known);
  }

  /** Keep what is learned. */
  keep(learn: (known: readonly KnownProject[]) => readonly KnownProject[]): Promise<readonly KnownProject[]> {
    this.writes += 1;
    this.known = learn(this.known);
    return Promise.resolve(this.known);
  }

  /** Keep the project changed, with its line, when its history is as long as it was when the change was opened. */
  async change(
    { id, seen }: Opened,
    change: (known: readonly KnownProject[]) => ChangedProject,
  ): Promise<KnownProject> {
    const log = this.known.find((project) => project.id === id)?.log ?? [];
    unchangedSince(log, seen, 'project');
    const { project, step } = change(this.known);
    const kept = { ...project, log: [...log, step] };
    await this.keep((known) => [...known.filter((one) => one.id !== id), kept]);
    return kept;
  }
}

/** Keep in this store the project an assignment names, with its line; none when it names none. */
async function keepNamed(
  store: MemoryProjects,
  naming: (known: readonly KnownProject[]) => ChangedProject | null,
): Promise<void> {
  const changed = naming(store.known);
  if (changed === null) return;
  const kept = store.known.find(({ id }) => id === changed.project.id);
  await store.change({ id: changed.project.id, seen: kept?.log?.length ?? 0 }, () => changed);
}

/** A workspace whose tracker renames a project: its use cases, stores and what the tracker answers next. */
export interface Renaming {
  readonly plans: PlanService;
  readonly money: PaymentsService;
  readonly costs: CostsService;
  readonly tracker: { tasks: SourcedTask[]; today: string };
  readonly payments: MemoryPayments;
  readonly procurements: MemoryCosts;
  readonly projects: MemoryProjects;
  readonly naming: ProjectsService;
}

/** The fixtures' payments over the tasks of `originTasks`, on 3 Dec 2026, with these projects known. */
export async function renamingCopy(known: readonly KnownProject[] = []): Promise<Renaming> {
  const [payments, procurements, projects] = [await loadedPayments(), new MemoryCosts(), new MemoryProjects(known)];
  payments.names = (naming) => keepNamed(projects, naming);
  const tracker = { tasks: originTasks('Acme — Website'), today: '2026-12-03' };
  const clock = { ...CLOCK, today: () => tracker.today };
  const sources = makePlanSources(payments, procurements);
  const tasks = { ...sources.tasks, tasks: () => Promise.resolve(tracker.tasks) };
  const plans = new PlanService({ ...sources, tasks, projects, clock });
  const books = { payments, plans, clock };
  const services = { money: new PaymentsService(books), costs: new CostsService(procurements, books) };
  const naming = new ProjectsService({ store: projects, plans, clock });
  return { tracker, plans, ...services, naming, payments, procurements, projects };
}
