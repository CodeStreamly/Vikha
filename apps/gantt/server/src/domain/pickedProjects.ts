// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Making a project together with one of the tracker's, picked by whoever makes it: its tasks and dates come from there.
 *
 * @remarks
 * It is called as the tracker calls it, and has its key for a code, unless something else is typed. A tracker's project
 * is taken once: by the project of Vikha it is the source of, or by the settings that read it already.
 *
 * @security one who sees only some projects - a project of the tracker taken by another they do not see is told taken
 *   and no more, and so are the tasks whose keys start as its own do
 */
import type { Access, TrackerProjectListed, TrackerProjects } from '@vikha/domain';
import type { ChangedProject } from './changingProjects.ts';
import { madeOf, refuseMaker, type AnyMaking, type NamesAsked } from './makingProjects.ts';
import { codeOfKey } from './namingChecks.ts';
import { projectKey } from './projectKeys.ts';
import type { KnownProject } from './projects.ts';
import { RefusedError } from './recording.ts';
import { isProjectReached } from './seen.ts';
import { filled } from './values.ts';

/** A project as the tracker has it now, with the id Vikha keeps for it as a source. */
export interface TrackerProjectFound {
  readonly key: string;
  readonly name: string;
  readonly source: string;
}

/** What the project picked is to be called: an empty name and a null code take the tracker's own. */
export type PickAsked = NamesAsked;

/** A project to make of the tracker's one found. */
export interface Picked {
  readonly found: TrackerProjectFound;
  readonly asked: PickAsked;
}

/** What it is made with; its `starts` are of the tasks kept in Vikha, and `chosen` what is read of the tracker. */
interface Picking extends AnyMaking {
  readonly chosen: TrackerProjects;
}

/** A project of the tracker picked that is taken already. */
export class TrackerProjectTakenError extends RefusedError {
  /** What the page knows the refusal by. */
  readonly kind = 'jira-taken';
  /** The name of the project that has it; null when none has, or the person does not see it. */
  readonly holder: string | null;

  /** The refusal of the tracker's project with this key. */
  constructor(key: string, holder: string | null) {
    super(`The tracker’s project ${key} is taken already${holder === null ? '' : `: by «${holder}»`}`);
    this.holder = holder;
  }
}

/** The project of these the tracker's one is the source of; undefined when it is of none. */
function holderOf(known: readonly KnownProject[], source: string): KnownProject | undefined {
  return known.find(({ sources }) => sources.some(({ id }) => id === source));
}

/** Whether the workspace reads the tracker's project with this key. */
function isRead(chosen: TrackerProjects, key: string): boolean {
  return chosen === 'all' || chosen.includes(key);
}

/** What of a tracker's project is told is taken by: the projects known, those read, and those the person sees. */
interface TakenBeside {
  readonly known: readonly KnownProject[];
  readonly chosen: TrackerProjects;
  readonly projects: Access['projects'];
}

/** The tracker's projects as they are offered to one who sees these: each taken or not, and by what they see. */
export function listedFor(
  found: readonly TrackerProjectFound[],
  { known, chosen, projects }: TakenBeside,
): TrackerProjectListed[] {
  return found.map(({ key, name, source }) => {
    const holder = holderOf(known, source);
    const isSeen = holder !== undefined && isProjectReached(projects, holder.id);
    return {
      key,
      name,
      taken: holder !== undefined || isRead(chosen, key),
      ...(isSeen ? { project: holder.name } : {}),
    };
  });
}

/** Refuse a project whose tasks' keys would start as those of tasks kept in Vikha do, or would. */
function refuseSameStart(known: readonly KnownProject[], key: string, { starts, projects }: Picking): void {
  const holders = starts.flatMap(({ start, project }) => (start === key ? [project] : []));
  const [holder] = [...holders, ...known.flatMap((one) => (projectKey(one) === key ? [one.id] : []))];
  if (holder === undefined) return;
  const seen = known.find(({ id }) => id === holder && isProjectReached(projects, id));
  const whose = seen === undefined ? 'another project' : `«${seen.name}»`;
  throw new RefusedError(
    `The keys of tasks of ${whose}, kept in Vikha, start with ${key}, as those of the tracker’s project do: ` +
      'a key is of one task. Pick another project',
  );
}

/**
 * The project made of the tracker's beside those known, and the first line of its history, checked.
 *
 * @throws TrackerProjectTakenError when it is taken; RefusedError with the reason the form shows, a FieldRefusedError
 * when one field is at fault.
 */
export function pickedProject(
  known: readonly KnownProject[],
  { found, asked }: Picked,
  picking: Picking,
): ChangedProject {
  refuseMaker(picking);
  const { key, name, source } = found;
  const held = holderOf(known, source);
  if (held !== undefined || isRead(picking.chosen, key)) {
    const isSeen = held !== undefined && isProjectReached(picking.projects, held.id);
    throw new TrackerProjectTakenError(key, isSeen ? held.name : null);
  }
  refuseSameStart(known, key, picking);
  const codeMade = (isTaken: (said: string) => boolean): string | null => {
    const code = codeOfKey(key);
    return code === null || isTaken(code) ? null : code;
  };
  const behind = { sources: [{ id: source, name, key }] };
  const told = [`together with the tracker’s project ${key} «${name}»`];
  const called = { ...asked, name: filled(asked.name.trim()) ?? name };
  return madeOf(known, { behind, asked: called, codeMade, told }, picking);
}
