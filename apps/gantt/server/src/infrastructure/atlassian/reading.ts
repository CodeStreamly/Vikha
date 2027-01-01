// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What a pull of a Jira site reads: the projects found, the site's statuses, the fields asked of each task, and what tells
 * a task's project, a field of the site's or Jira's own project.
 *
 * @remarks
 * Where a person said what a project is ({@link TrackerShape}), every task is read so; a field they named that no task
 * carries tells nothing, so nobody is left with tasks of no project. Where nobody did, it is decided for each Jira
 * project by itself, the first time tasks of it are read: by the field that may tell it when more than half of them carry
 * it, else by the Jira project, so a stray value leaves no other task without a project. What the release before several
 * projects read was told by the field alone, and stays so when a single task carries it. The decision stays, whatever its
 * tasks carry later.
 */
import type { ProjectWay } from '../../domain/workspace.ts';
import { HttpStatusError } from '../http.ts';
import { parsed } from '../parse.ts';
import type { SiteProject } from './accounts.ts';
import { trackerFields } from './issues.ts';
import { ownProjectIn, SITE_FIELDS, SITE_STATUSES, type RawItem } from './raw.ts';
import type { ListedStatuses, TrackerShape } from './shape.ts';
import type { ReadSite } from './site.ts';
import type { SiteProjects } from './tasks.ts';

/** What tells a task's project where it is not a field: Jira's own project. */
const OWN: ProjectWay = { by: 'own' };

/** The fields asked of each task, those among them that tell a project, and the one that may tell a project not told yet. */
interface AskedFields {
  readonly fields: readonly string[];
  readonly telling: readonly string[];
  readonly field: string | null;
}

/**
 * What a pull reads: the projects found, those chosen and not found, by their keys, the fields asked and the statuses the
 * site lists.
 */
export interface Reading extends AskedFields {
  readonly projects: readonly SiteProject[];
  readonly missing: readonly string[];
  readonly statuses: ListedStatuses;
}

/**
 * What a search told of the fields that tell projects: their options' names now by their ids, and which of the fields
 * each task of a Jira project carries, by the project's key; a project with no task has no entry.
 */
export interface Carried {
  readonly names: ReadonlyMap<string, string>;
  readonly fields: ReadonlyMap<string, readonly ReadonlySet<string>[]>;
}

/** The key of the Jira project a task is of, which its own key begins with. */
export function projectKeyOf(key: string): string {
  return key.slice(0, key.lastIndexOf('-'));
}

/** The fields Vikha told projects by at the pulls before; the usual one after a release that knew no other way. */
function fieldsKept(before: SiteProjects | null, { fields }: TrackerShape): string[] {
  if (before === null) return [];
  if (before.ways === undefined) return [fields.project];
  return Object.values(before.ways).flatMap((way) => (way.by === 'field' ? [way.field] : []));
}

/** The fields the chart reads that the site lists: the one that tells projects, where it does, and the start. */
async function listedOn(read: ReadSite, { fields }: TrackerShape): Promise<readonly [string[], string[]]> {
  const listed = parsed(SITE_FIELDS, await read({ path: '/rest/api/3/field' }));
  const isTelling = listed.some(
    ({ id, name, schema }) =>
      id === fields.project && schema?.type === 'option' && name?.trim().toLowerCase() === 'project',
  );
  return [isTelling ? [fields.project] : [], listed.some(({ id }) => id === fields.start) ? [fields.start] : []];
}

/** The fields to ask where these may tell a project, the first of them one not told yet, and these hold the start. */
function askedBy(telling: readonly string[], start: readonly string[]): AskedFields {
  const each = [...new Set(telling)].sort();
  return { fields: trackerFields([...each, ...start]), telling: each, field: telling[0] ?? null };
}

/** The fields to ask on a site of this shape: those kept as they are, any other only where the site lists it. */
export async function askedOn(read: ReadSite, shape: TrackerShape, before: SiteProjects | null): Promise<AskedFields> {
  const { way, fields } = shape;
  if (way?.by === 'field') return askedBy([way.field], [fields.start]);
  if (way?.by === 'carried') return askedBy([way.field, ...fieldsKept(before, shape)], [fields.start]);
  const [listed, start] = await listedOn(read, shape);
  return askedBy(way === undefined ? [...listed, ...fieldsKept(before, shape)] : [], start);
}

/** The answers by which a site keeps its statuses from this account: its tasks are read all the same. */
const UNTOLD: ReadonlySet<number> = new Set([401, 403, 404]);

/** What the site answers of its statuses; an empty list where it refuses to. */
async function statusesAnswered(read: ReadSite): Promise<string> {
  try {
    return await read({ path: '/rest/api/3/status' });
  } catch (error: unknown) {
    if (error instanceof HttpStatusError && UNTOLD.has(error.status)) return '[]';
    throw error;
  }
}

/** The statuses the site lists, those with a name and a category; none where it refuses to tell them. */
export async function statusesOn(read: ReadSite): Promise<ListedStatuses> {
  const listed = parsed(SITE_STATUSES, await statusesAnswered(read));
  return Object.fromEntries(
    listed.flatMap(({ id, name, statusCategory: { key: category } = {} }) =>
      name === undefined || category === undefined ? [] : [[id, { name, category }]],
    ),
  );
}

/** The site's part of the state a pull leaves: the site, its shape, and what the pulls before told of its projects. */
interface Told {
  readonly site: string;
  readonly shape: TrackerShape;
  readonly before: SiteProjects | null;
  /** Whether the release before several projects read the Jira project with this key, and told it by the field. */
  readonly isOfBefore: (key: string) => boolean;
}

/**
 * What tells every project where a person said it: the field they named, unless no task carries it.
 *
 * @remarks
 * While a chosen project is not found, the field that told projects before tells them still, though only the tasks of
 * that one may carry it.
 */
function wayForAll({ field, missing }: Reading, carried: Carried, { shape, before }: Told): ProjectWay {
  if (field === null) return OWN;
  const told = before?.way?.by === 'field' ? [before.way.field] : fieldsKept(before, shape);
  const isCarried = [...carried.fields.values()].flat().some((fields) => fields.has(field));
  return isCarried || (missing.length > 0 && told.includes(field)) ? { by: 'field', field } : OWN;
}

/** What tells each Jira project a task of was read, by its id: as decided before, else by what its tasks carry now. */
function waysDecided(
  { field, projects }: Reading,
  carried: Carried,
  { before, isOfBefore }: Told,
): SiteProjects['ways'] {
  const decided = projects.flatMap(({ id, key }): [string, ProjectWay][] => {
    const tasks = carried.fields.get(key);
    if (tasks === undefined) return [];
    const carrying = tasks.filter((fields) => field !== null && fields.has(field)).length;
    const isByField = carrying > (isOfBefore(key) ? 0 : tasks.length / 2);
    return [[id, field !== null && isByField ? { by: 'field', field } : OWN]];
  });
  return { ...Object.fromEntries(decided), ...before?.ways };
}

/** What tells the tasks' projects after a pull, and the names their options and Jira projects had when last read. */
export function projectsTold(reading: Reading, carried: Carried, told: Told): SiteProjects {
  const { site, shape, before } = told;
  const own = Object.fromEntries(reading.projects.map(({ id, name }) => [id, name]));
  const names = { ...before?.names, ...Object.fromEntries(carried.names) };
  const kept = { site, names, own: { ...before?.own, ...own } };
  if (shape.way === undefined || shape.way.by === 'carried') {
    return { ...kept, ways: waysDecided(reading, carried, told) };
  }
  return { ...kept, way: wayForAll(reading, carried, told), ways: before?.ways ?? {} };
}

/** Whether a task the search did not name stays: it is of a chosen project not found, and of none that was read. */
export function isLeft(raw: RawItem, { missing, projects }: Reading): boolean {
  const own = ownProjectIn(raw.fields?.['project']);
  return missing.includes(projectKeyOf(raw.key)) && !projects.some(({ id }) => id === own?.id);
}
