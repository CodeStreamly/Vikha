// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Making a project: in Vikha itself, with no project of a tracker behind it, and what one picked of the tracker's
 * (`pickedProjects.ts`) is made by as well.
 *
 * @remarks
 * What it is called is checked as a rename is, with the same words. The code of one kept in Vikha is the key its tasks
 * are numbered by: made of its name when none is asked for, the next one free. Its id is one no project has or had and no payment or
 * procurement is kept under, so nothing kept before it becomes its own by itself.
 *
 * @security one who sees only some projects - the new one has no id yet, so no name is let through as already its own
 */
import { latinIn, type ProjectChange, type ProjectDays } from '@vikha/domain';
import type { ChangedProject, ProjectChanging } from './changingProjects.ts';
import { codeSaid, formerBeside, refuseNaming } from './namingChecks.ts';
import { daysChecked } from './ownDays.ts';
import { claimRefusal } from './projectClaims.ts';
import { idRead } from './projectNames.ts';
import { freeId, type KnownProject } from './projects.ts';
import { logged, reasonProblem, RefusedError } from './recording.ts';
import { keyFor } from './taskPrefix.ts';
import { filled } from './values.ts';

/** Who makes a project, and why. */
export type ProjectMade = Omit<ProjectChange, 'summary'>;

/** The id of a project not made yet: no other has it. */
const UNMADE = '';

/** What a project to make is called; its code null when none is asked for. */
export interface NamesAsked {
  readonly name: string;
  readonly code: string | null;
  readonly formerNames: readonly string[];
}

/** A project to make in Vikha: what it is called and its days. */
export interface ProjectAsked extends NamesAsked, Readonly<ProjectDays> {}

/** What any project is made with: who makes it and why, and what it is checked against; its line's words are its own. */
export interface AnyMaking extends Omit<ProjectChanging, 'change' | 'today'> {
  readonly change: ProjectMade;
}

/** What a project in Vikha is made with. */
interface ProjectMaking extends AnyMaking {
  /** The workspace's address, for the key of a project whose name makes none. */
  readonly address: string;
}

/** A project before it is checked: what is behind it, what it is called, and its code when none is asked for. */
interface Drafted {
  readonly behind: Pick<KnownProject, 'sources' | 'own'>;
  readonly asked: NamesAsked;
  /** The code made for it, told which are another's; null for none. */
  readonly codeMade: (isTaken: (said: string) => boolean) => string | null;
  /** What its line says is behind it. */
  readonly told: readonly string[];
}

/** What the line that made the project says, what is behind it told so. */
function madeWords({ name, code, formerNames }: KnownProject, told: readonly string[]): string {
  const former = formerNames.map((one) => `«${one.name}»`).join(', ');
  const said = [
    ...(code === undefined ? [] : [`code «${code}»`]),
    ...told,
    ...(former === '' ? [] : [`former names: ${former}`]),
  ];
  return `New project «${name}»: ${said.join('; ')}`;
}

/**
 * What the project's id is made from: its name, or the Latin letters it is read with when it has none, or a plain word.
 *
 * @remarks
 * The id all names with no Latin letter share reads on the page as no project at all.
 */
function idWords(name: string): string {
  return idRead(name) === null ? (filled(latinIn(name)) ?? 'project') : name;
}

/**
 * Refuse a project whose maker the plan does not name, or whose reason is too long.
 *
 * @throws RefusedError with the reason the form shows.
 */
export function refuseMaker({ change, people }: Pick<AnyMaking, 'change' | 'people'>): void {
  const problem = reasonProblem(change, people);
  if (problem !== null) throw new RefusedError(problem);
}

/**
 * The project drafted so beside those known, and the first line of its history, what it is called checked.
 *
 * @throws FieldRefusedError naming the field at fault.
 */
export function madeOf(known: readonly KnownProject[], drafted: Drafted, making: AnyMaking): ChangedProject {
  const { change, projects, keptUnder, starts, at } = making;
  const { behind, asked, codeMade, told } = drafted;
  const name = asked.name.trim();
  const said = asked.formerNames.map((former) => ({ name: former.trim(), until: null }));
  const formerNames = formerBeside(name, said);
  const held = { id: UNMADE, name, formerNames: [], ...behind };
  const beside = { held, others: known, projects, keptUnder, starts };
  const isTaken = (one: string): boolean => claimRefusal({ field: 'code', said: one }, beside) !== null;
  const code = codeSaid(asked.code) ?? codeMade(isTaken);
  const claims = [
    { field: 'name', said: name } as const,
    ...(code === null ? [] : [{ field: 'code', said: code } as const]),
    ...formerNames.map((former) => ({ field: 'formerNames', said: former.name }) as const),
  ];
  refuseNaming(claims, formerNames.length, beside);
  const id = freeId(idWords(name), known, keptUnder);
  const project = { ...held, id, ...(code === null ? {} : { code }), formerNames };
  return { project, step: logged({ ...change, summary: madeWords(project, told) }, at) };
}

/**
 * The project made in Vikha beside those known, and the first line of its history, checked.
 *
 * @throws RefusedError with the reason the form shows, a FieldRefusedError when one field is at fault.
 */
export function madeProject(
  known: readonly KnownProject[],
  asked: ProjectAsked,
  making: ProjectMaking,
): ChangedProject {
  refuseMaker(making);
  const own = daysChecked(asked);
  const { address } = making;
  const codeMade = (has: (said: string) => boolean): string => keyFor({ name: asked.name, address }, { has });
  const told = [`start ${own.start}`, ...(own.deadline === null ? [] : [`deadline ${own.deadline}`])];
  return madeOf(known, { behind: { sources: [], own }, asked, codeMade, told }, making);
}
