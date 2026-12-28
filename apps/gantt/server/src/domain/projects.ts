// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The projects a workspace knows: each keeps its id when its name changes, and the names it had.
 *
 * @remarks
 * A task source may name a project with an id of its own that stays through a rename. A project whose source is known
 * is the same project whatever it is called now. A source not known yet, and a task with no source's id, is of the
 * project the task source itself called so: by the name of one of its sources or, for a project of no source, by the
 * name it had before anyone changed it in Vikha. A name typed in Vikha, or one a project only had before, never makes
 * the two one, since that would be a guess. Without a source's id a project is its name, as nothing else tells it from
 * another.
 *
 * A project may also be renamed and given a code in Vikha: that name stays until the source itself calls the project
 * something else than it did.
 *
 * A payment or a procurement is kept under a project's id. One under the id of a project of the plan is that
 * project's, whatever the others are or were called; a project of its name alone is kept as one of its own once a
 * former name of another gives its id.
 *
 * A project made in Vikha itself is no source's: no task of one is ever its own, and one a source calls the same is another
 * project, under an id the own one neither has nor had.
 */
import type { GanttProject, IsoDate, LogEntry, ProjectAction, ProjectBefore, ProjectDays } from '@vikha/domain';
import { canKeepName, idsBefore, idsOf, isAmong, isSameName, slug, type NamedProject } from './projectNames.ts';
import { sourceNow, sourceOf, type ProjectSource, type SeenProject } from './sourcedProjects.ts';
import type { SourcedTask } from './tasks.ts';
import { filled } from './values.ts';

/** A line of a project's history, with what the project was before it; the line that made it has nothing before. */
export interface ProjectStep extends LogEntry<ProjectAction> {
  readonly before?: ProjectBefore;
}

/** A project the workspace knows: what it is told by, its sources and its history. */
export interface KnownProject extends NamedProject {
  readonly sources: readonly ProjectSource[];
  /** The days of one made in Vikha itself, which has no source; absent for any other. */
  readonly own?: Readonly<ProjectDays>;
  /** What people changed of the above in Vikha, oldest first; absent when nobody did. */
  readonly log?: readonly ProjectStep[];
}

/** The only one of these; null when there is none, or more than one. */
function onlyOne<T>(found: readonly T[]): T | null {
  const [first] = found;
  return first === undefined || found.length > 1 ? null : first;
}

/** The project with these names among those it had until this day, but for its name now and those it had already. */
function withFormer(project: KnownProject, names: readonly string[], until: IsoDate): KnownProject {
  const told = [project.name, ...project.formerNames.map(({ name }) => name)];
  const more = names.filter((name) => !told.some((one) => isSameName(one, name)));
  return { ...project, formerNames: [...project.formerNames, ...more.map((name) => ({ name, until }))] };
}

/** The project under this name from this day; its name till then among those it had. */
function named(project: KnownProject, name: string, today: IsoDate): KnownProject {
  if (isSameName(project.name, name)) return { ...project, name };
  const others = project.formerNames.filter((former) => !isSameName(former.name, name));
  return { ...project, name, formerNames: [...others, { name: project.name, until: today }] };
}

/** The project after its sources were read again: the very same when none of them was renamed or given another key. */
function readAgain(project: KnownProject, seen: ReadonlyMap<string, ProjectSource>, today: IsoDate): KnownProject {
  return project.sources.reduce<KnownProject>((held, source) => {
    const now = sourceNow(source, seen.get(source.id));
    if (now === source) return held;
    const sources = held.sources.map((one) => (one.id === source.id ? now : one));
    return { ...(now.name === source.name ? held : named(held, now.name, today)), sources };
  }, project);
}

/**
 * The projects after their sources were read again, each without a name it left that it may not keep beside the others
 * as they are called now: the names left in one read are weighed together.
 */
function allReadAgain(
  known: readonly KnownProject[],
  seen: ReadonlyMap<string, ProjectSource>,
  today: IsoDate,
): readonly KnownProject[] {
  const read = known.map((held) => ({ held, now: readAgain(held, seen, today) }));
  return read.map(({ held, now }) => {
    if (now === held) return held;
    const others = read.flatMap((one) => (one.now === now ? [] : [one.now]));
    const isKept = (name: string): boolean => isAmong(held.formerNames, name) || canKeepName(held, name, others);
    return { ...now, formerNames: now.formerNames.filter(({ name }) => isKept(name)) };
  });
}

/** An id no project has or had, and none of these beside: made from the name, with a number after it when it is taken. */
export function freeId(name: string, known: readonly KnownProject[], beside: ReadonlySet<string> = new Set()): string {
  const taken = new Set([...known.flatMap(idsOf), ...beside]);
  const first = slug(name);
  let id = first;
  for (let next = 2; taken.has(id); next += 1) id = `${first}${String(next)}`;
  return id;
}

/**
 * The names the task source gave a project that came from it: its sources' names, or for one of no source the name it
 * had before anyone changed it in Vikha.
 */
function givenNames({ name, sources, log = [] }: KnownProject): readonly string[] {
  return sources.length > 0 ? sources.map((source) => source.name) : [log[0]?.before?.name ?? name];
}

/** The only project the task source called so; null when there is none, or more than one. */
function givenName(known: readonly KnownProject[], name: string): KnownProject | null {
  const came = known.filter(({ own }) => own === undefined);
  return onlyOne(came.filter((project) => givenNames(project).some((given) => isSameName(given, name))));
}

/** The project of the task source that got its id from this name, whatever it is called now. */
function firstNamed(known: readonly KnownProject[], name: string): KnownProject | null {
  return known.find(({ id, own }) => own === undefined && id === slug(name)) ?? null;
}

/**
 * The projects with this one's source on the only project the task source called so, else on the one of no source that
 * got its id from the name, else on a new project; the names it was read with that the project may keep are among those
 * it had.
 */
function withSource(known: readonly KnownProject[], seen: SeenProject, today: IsoDate): readonly KnownProject[] {
  const { name, earlier } = seen;
  const same =
    givenName(known, name) ??
    firstNamed(
      known.filter(({ sources }) => sources.length === 0),
      name,
    );
  const held: KnownProject = same ?? { id: freeId(name, known), name, sources: [], formerNames: [] };
  const left = earlier.filter((one) => canKeepName(held, one, known));
  const joined = withFormer({ ...held, sources: [...held.sources, sourceOf(seen)] }, left, today);
  return same === null ? [...known, joined] : known.map((project) => (project === same ? joined : project));
}

/**
 * The projects known once these were seen in the tasks on this day: the renamed ones under their new names, the ones
 * not known yet added.
 *
 * @remarks
 * A project nothing changed on is the very same object, so a caller tells what to keep.
 */
export function recognized(
  known: readonly KnownProject[],
  seen: readonly SeenProject[],
  today: IsoDate,
): readonly KnownProject[] {
  const read = new Map(seen.map((one) => [one.id, one]));
  const held = new Set(known.flatMap(({ sources }) => sources.map(({ id }) => id)));
  return seen
    .filter(({ id }) => !held.has(id))
    .reduce<readonly KnownProject[]>((all, one) => withSource(all, one, today), allReadAgain(known, read, today));
}

/** A project that is only its name, as the tasks of a source with no ids name it. */
function onlyNamed({ id, name }: Pick<KnownProject, 'id' | 'name'>): KnownProject {
  return { id, name, sources: [], formerNames: [] };
}

/** The id of a project that is only its name: the one the name makes, unless a project made in Vikha has or had it. */
function idAlone(name: string, known: readonly KnownProject[]): string {
  const id = slug(name);
  return known.some((one) => one.own !== undefined && idsOf(one).includes(id)) ? freeId(name, known) : id;
}

/** The project of this name when nothing but the name tells it, as `projectOf` says. */
function namedAlone(known: readonly KnownProject[], name: string): KnownProject {
  return givenName(known, name) ?? firstNamed(known, name) ?? onlyNamed({ id: idAlone(name, known), name });
}

/**
 * The project a task names: the very one a task kept in Vikha is of, else a known one by its source, else the only one the task source called so, else the one that
 * got its id from the name, whatever it is called now, else one that is only its name.
 */
export function projectOf(known: readonly KnownProject[]): (task: SourcedTask) => KnownProject | null {
  const bySource = new Map(known.flatMap((project) => project.sources.map(({ id }) => [id, project])));
  const byId = new Map(known.map((project) => [project.id, project]));
  return ({ project, origin, keptIn }) => {
    if (keptIn !== undefined) return byId.get(keptIn) ?? null;
    const name = filled(project);
    if (name === null) return null;
    const sourced = origin === undefined ? undefined : bySource.get(origin.id);
    return sourced ?? namedAlone(known, name);
  };
}

/**
 * Where a record kept under this project id belongs among these, the kept and the plan's: the project whose former
 * name gave the id, when it is no project's own; the id as it is when none or several had such a name.
 */
export function projectNow(known: readonly KnownProject[], kept: string | null): string | null {
  if (kept === null || known.some(({ id }) => id === kept)) return kept;
  return onlyOne(known.filter((project) => idsBefore(project).includes(kept)))?.id ?? kept;
}

/** The projects known, and those the plan shows that are only their names. */
export function knownWith(known: readonly KnownProject[], shown: readonly GanttProject[]): readonly KnownProject[] {
  const held = new Set(known.map(({ id }) => id));
  return [...known, ...shown.filter(({ id }) => !held.has(id)).map(onlyNamed)];
}

/**
 * The projects known, and those these tasks name by the name alone whose id a former name of a known one gives, or
 * gave way to a project made in Vikha.
 *
 * @remarks
 * Kept from then on, such a project has its id for its own, so what is kept under the id stays its own when the tasks
 * no longer name it. Without such a former name nothing else brings what is kept under the id, and none is added.
 */
export function withNamedAlone(known: readonly KnownProject[], tasks: readonly SourcedTask[]): readonly KnownProject[] {
  const given = new Set(known.flatMap(idsBefore));
  const of = projectOf(known);
  const alone = tasks
    .flatMap((task) => of(task) ?? [])
    .filter((project) => !known.includes(project))
    .filter(({ id, name }) => given.has(id) || id !== slug(name));
  return [...new Set(alone.map(({ name }) => name))].reduce<readonly KnownProject[]>((all, name) => {
    const project = namedAlone(all, name);
    return all.includes(project) ? all : [...all, project];
  }, known);
}

/** The first group that holds any project, when it holds one alone; null when none does, or that one holds several. */
function certain(groups: readonly (readonly GanttProject[])[]): string | null {
  return onlyOne(groups.find((group) => group.length > 0) ?? [])?.id ?? null;
}

/**
 * The project said by its id, by its name, by its code when no project has that name now, or by a former name when
 * none has that code either; null when not certain.
 */
export function projectNamed(projects: readonly GanttProject[], said: string): string | null {
  if (filled(said.trim()) === null) return null;
  if (projects.some(({ id }) => id === said)) return said;
  return certain([
    projects.filter(({ name }) => isSameName(name, said)),
    projects.filter(({ code }) => code !== undefined && isSameName(code, said)),
    projects.filter(({ formerNames = [] }) => formerNames.some(({ name }) => isSameName(name, said))),
  ]);
}
