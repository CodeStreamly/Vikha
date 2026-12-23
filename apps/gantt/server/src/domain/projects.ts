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
 */
import type { GanttProject, IsoDate, LogEntry, ProjectAction, ProjectNaming } from '@vikha/domain';
import { canKeepName, idsBefore, idsOf, isAmong, isSameName, slug, type NamedProject } from './projectNames.ts';
import type { ProjectSource, SeenProject } from './sourcedProjects.ts';
import type { SourcedTask } from './tasks.ts';
import { filled } from './values.ts';

/** A line of a project's history, with what the project was called before it. */
export interface ProjectStep extends LogEntry<ProjectAction> {
  readonly before: ProjectNaming;
}

/** A project the workspace knows: what it is told by, its sources and its history. */
export interface KnownProject extends NamedProject {
  readonly sources: readonly ProjectSource[];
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

/** The project after its sources were read again: the very same when none of them was renamed. */
function readAgain(project: KnownProject, names: ReadonlyMap<string, string>, today: IsoDate): KnownProject {
  return project.sources.reduce<KnownProject>((held, source) => {
    const name = names.get(source.id) ?? source.name;
    if (name === source.name) return held;
    const sources = held.sources.map((one) => (one.id === source.id ? { ...one, name } : one));
    return { ...named(held, name, today), sources };
  }, project);
}

/**
 * The projects after their sources were read again, each without a name it left that it may not keep beside the others
 * as they are called now: the names left in one read are weighed together.
 */
function allReadAgain(
  known: readonly KnownProject[],
  names: ReadonlyMap<string, string>,
  today: IsoDate,
): readonly KnownProject[] {
  const read = known.map((held) => ({ held, now: readAgain(held, names, today) }));
  return read.map(({ held, now }) => {
    if (now === held) return held;
    const others = read.flatMap((one) => (one.now === now ? [] : [one.now]));
    const isKept = (name: string): boolean => isAmong(held.formerNames, name) || canKeepName(held, name, others);
    return { ...now, formerNames: now.formerNames.filter(({ name }) => isKept(name)) };
  });
}

/** An id no project has or had: made from the name, with a number after it when it is taken. */
function freeId(name: string, known: readonly KnownProject[]): string {
  const taken = new Set(known.flatMap(idsOf));
  const first = slug(name);
  let id = first;
  for (let next = 2; taken.has(id); next += 1) id = `${first}${String(next)}`;
  return id;
}

/**
 * The names the task source gave the project: its sources' names, or for one of no source the name it had before
 * anyone changed it in Vikha.
 */
function givenNames({ name, sources, log = [] }: KnownProject): readonly string[] {
  return sources.length > 0 ? sources.map((source) => source.name) : [log[0]?.before.name ?? name];
}

/** The only project the task source called so; null when there is none, or more than one. */
function givenName(known: readonly KnownProject[], name: string): KnownProject | null {
  return onlyOne(known.filter((project) => givenNames(project).some((given) => isSameName(given, name))));
}

/** The project that got its id from this name, whatever it is called now. */
function firstNamed(known: readonly KnownProject[], name: string): KnownProject | null {
  return known.find(({ id }) => id === slug(name)) ?? null;
}

/**
 * The projects with this one's source on the only project the task source called so, else on the one of no source that
 * got its id from the name, else on a new project; the names it was read with that the project may keep are among those
 * it had.
 */
function withSource(known: readonly KnownProject[], seen: SeenProject, today: IsoDate): readonly KnownProject[] {
  const { id, name, earlier } = seen;
  const same =
    givenName(known, name) ??
    firstNamed(
      known.filter(({ sources }) => sources.length === 0),
      name,
    );
  const held: KnownProject = same ?? { id: freeId(name, known), name, sources: [], formerNames: [] };
  const left = earlier.filter((one) => canKeepName(held, one, known));
  const joined = withFormer({ ...held, sources: [...held.sources, { id, name }] }, left, today);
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
  const names = new Map(seen.map(({ id, name }) => [id, name]));
  const held = new Set(known.flatMap(({ sources }) => sources.map(({ id }) => id)));
  return seen
    .filter(({ id }) => !held.has(id))
    .reduce<readonly KnownProject[]>((all, one) => withSource(all, one, today), allReadAgain(known, names, today));
}

/** A project that is only its name, as the tasks of a source with no ids name it. */
function onlyNamed({ id, name }: Pick<KnownProject, 'id' | 'name'>): KnownProject {
  return { id, name, sources: [], formerNames: [] };
}

/**
 * The project a task names: a known one by its source, else the only one the task source called so, else the one that
 * got its id from the name, whatever it is called now, else one that is only its name.
 */
export function projectOf(known: readonly KnownProject[]): (task: SourcedTask) => KnownProject | null {
  const bySource = new Map(known.flatMap((project) => project.sources.map(({ id }) => [id, project])));
  return ({ project, origin }) => {
    const name = filled(project);
    if (name === null) return null;
    const sourced = origin === undefined ? undefined : bySource.get(origin.id);
    const found = sourced ?? givenName(known, name);
    return found ?? firstNamed(known, name) ?? onlyNamed({ id: slug(name), name });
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
 * The projects known, and those these tasks name by the name alone whose id a former name of a known one gives.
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
    .filter((project) => given.has(project.id) && !known.includes(project));
  return [...known, ...new Map(alone.map((project) => [project.id, project])).values()];
}

/** What a project of the chart says of itself: what it is called, the names it had and its history. */
export type ProjectShown = Omit<GanttProject, 'priority' | 'team'>;

/** The project as the chart names it; what it has none of is left out. */
export function projectShown({ id, name, code, formerNames, log = [] }: KnownProject): ProjectShown {
  return {
    id,
    name,
    ...(code === undefined ? {} : { code }),
    ...(formerNames.length > 0 ? { formerNames: [...formerNames] } : {}),
    ...(log.length > 0 ? { log: log.map((line, step) => ({ ...line, before: { ...line.before, step } })) } : {}),
  };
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
