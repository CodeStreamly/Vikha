// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Test data of the projects a workspace knows: a known project, one the tasks name, the store in memory, and the
 * fixtures' tasks from a tracker that gives their project an id and may rename it.
 *
 * @remarks
 * The defaults are pinned by `test/smoke/projectFactories.test.ts`.
 */
import type { ProjectAction, ProjectChange, TrackerProjects } from '@vikha/domain';
import { CostsService } from '../src/application/costs.ts';
import { PaymentsService } from '../src/application/money.ts';
import type { Books } from '../src/application/money.ts';
import { ProjectsService } from '../src/application/projectChanges.ts';
import type { Opened, ProjectsStore, ProjectWriting } from '../src/application/ports.ts';
import type { PickedBeside, ProjectPicking } from '../src/application/projectPorts.ts';
import type { WorkspaceEntry } from '../src/application/workspacePorts.ts';
import { PlanService } from '../src/application/refresh.ts';
import {
  changedProject,
  type ChangedProject,
  type NamingAsked,
  type ProjectChanging,
} from '../src/domain/changingProjects.ts';
import { unchangedSince } from '../src/domain/conflict.ts';
import { projectKey, type StartHeld } from '../src/domain/projectKeys.ts';
import type { KnownProject, ProjectStep } from '../src/domain/projects.ts';
import { FieldRefusedError, RefusedError } from '../src/domain/recording.ts';
import type { SeenProject } from '../src/domain/sourcedProjects.ts';
import type { StoredPayment } from '../src/domain/stored.ts';
import type { KeysBeside } from '../src/domain/taskNumbers.ts';
import type { SourcedTask } from '../src/domain/tasks.ts';
import { makePlanSources } from './moneyServices.ts';
import { CLOCK, loadedPayments, MemoryCosts, sourcedTasks, type MemoryPayments } from './support.ts';
import { OWNERS_RIGHTS } from '../src/domain/rights.ts';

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

/** The change by pm-1 on 3 Dec 2026 of one who sees every project, no record kept; any of it may be given. */
export function makeChanging(over: Partial<ProjectChanging> = {}): ProjectChanging {
  const now = { today: '2026-12-03', at: '2026-12-03T14:05' };
  const person = { people: new Set(['pm-1']), rights: OWNERS_RIGHTS } as const;
  return { change: makeProjectChange(), ...person, keptUnder: new Set(), starts: [], ...now, ...over };
}

/** What a change is refused over: the website beside Lumen Works, by one who sees every project, unless given. */
type Refusing = Partial<ProjectChanging> & {
  readonly held?: KnownProject;
  readonly others?: readonly KnownProject[];
};

/** What a refused save says: its field (null: of the whole form) and its words; «kept» when it is taken. */
export function saveRefusal(save: () => unknown): readonly [string | null, string] {
  try {
    save();
  } catch (error: unknown) {
    if (error instanceof FieldRefusedError) return [error.field, error.message];
    if (error instanceof RefusedError) return [null, error.message];
    throw error;
  }
  return [null, 'kept'];
}

/** The refusal of this change, as {@link saveRefusal} says it. */
export function refusal(
  asked: NamingAsked,
  { held = makeKnown(), others = [makeLumen()], ...over }: Refusing = {},
): readonly [string | null, string] {
  return saveRefusal(() => changedProject([held, others], asked, makeChanging(over)));
}

/** This many projects, «site0» and on, each called as the website is. */
export function makeSites(count: number): KnownProject[] {
  return Array.from({ length: count }, (_, n) => makeKnown({ id: `site${String(n)}` }));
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

/** The website's tasks from the tracker that gives it an id, and one of Lumen Works, which it names by the name alone. */
export function tasksBesideLumen(): SourcedTask[] {
  return originTasks('Acme — Website').map((task) =>
    task.item.key === 'AC-6' ? { ...task, project: 'Lumen Works' } : task,
  );
}

/** The tasks a save of a project may number anew. */
export interface NumberedTasks {
  readonly starts: () => readonly StartHeld[];
  readonly number: (project: KnownProject) => void;
}

/** Which of the tracker's projects a workspace in memory reads, and how one more is read, with its line. */
interface TrackerRead {
  readonly chosen: () => TrackerProjects;
  readonly add: (key: string, entry: WorkspaceEntry) => Promise<void>;
}

/** The projects known in memory, and how many times they were written. */
export class MemoryProjects implements ProjectsStore {
  known: readonly KnownProject[];
  writes = 0;
  /** The workspace's own tasks; null where none are kept. */
  tasks: NumberedTasks | null = null;
  /** Whom each project made was opened to, by email; null for nobody. */
  readonly openedTo: (string | null)[] = [];
  /** The tracker's projects read, and how one is read too: none, and nothing kept, unless a test says so. */
  reads: TrackerRead = { chosen: () => [], add: () => Promise.resolve() };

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
  async change({ id, seen }: Opened, change: ProjectWriting): Promise<KnownProject> {
    const before = this.known.find((project) => project.id === id);
    const log = before?.log ?? [];
    unchangedSince(log, seen, 'project');
    const { project, step } = change(this.known, this.tasks?.starts() ?? []);
    const kept = { ...project, log: [...log, step] };
    await this.keep((known) => [...known.filter((one) => one.id !== id), kept]);
    if (before === undefined || projectKey(before) !== projectKey(kept)) this.tasks?.number(kept);
    return kept;
  }

  /** Keep the project made, with its line, and say whom it is opened to. */
  async add(make: ProjectWriting, maker: string | null): Promise<KnownProject> {
    const { project, step } = make(this.known, this.tasks?.starts() ?? []);
    const made = { ...project, log: [step] };
    await this.keep((known) => [...known, made]);
    this.tasks?.number(made);
    this.openedTo.push(maker);
    return made;
  }

  /** Keep the project made of the tracker's as `add` does, and the key among those read. */
  async pick(make: ProjectPicking, { maker, key, entry }: PickedBeside): Promise<KnownProject> {
    const made = await this.add((known, starts) => make(known, starts, this.reads.chosen()), maker);
    await this.reads.add(key, entry);
    return made;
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

/** What keys are made beside at the address `acme`, with no tracker's. */
export const atAcme = (): Promise<KeysBeside> => Promise.resolve({ address: 'acme', tracker: new Set<string>() });

/** The use cases of what projects are called over this store, new keys made at the address `acme`. */
export function namingOver(store: ProjectsStore, { plans, clock }: Omit<Books, 'payments'>): ProjectsService {
  return new ProjectsService({ store, plans, clock, keys: atAcme });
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

/** Keep this payment of the copy under another project id, any other field of it given otherwise. */
export async function keptUnderId(
  { payments }: Pick<Renaming, 'payments'>,
  id: string,
  project: string,
  over: Partial<StoredPayment> = {},
): Promise<void> {
  const held = await payments.get(id);
  if (held !== null) payments.stored.set(id, { ...held, project, ...over });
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
  const services = {
    money: new PaymentsService(books),
    costs: new CostsService(procurements, { ...books, team: sources.team }),
  };
  const naming = namingOver(projects, { plans, clock });
  return { tracker, plans, ...services, naming, payments, procurements, projects };
}
