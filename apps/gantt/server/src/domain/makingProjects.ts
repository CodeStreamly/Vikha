// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Making a project in Vikha itself, with no project of a tracker behind it.
 *
 * @remarks
 * What it is called is checked as a rename is, with the same words. Its code is the key its tasks are numbered by: made
 * of its name when none is asked for, the next one free. Its id is one no project has or had and no payment or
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

/** A project to make: what it is called and its days. */
export interface ProjectAsked extends Readonly<ProjectDays> {
  readonly name: string;
  readonly code: string | null;
  readonly formerNames: readonly string[];
}

/** What a project is made with: who makes it and why, and what it is checked against; its line's words are its own. */
interface ProjectMaking extends Omit<ProjectChanging, 'change' | 'today'> {
  readonly change: ProjectMade;
  /** The workspace's address, for the key of a project whose name makes none. */
  readonly address: string;
}

/** What the line that made the project says. */
function madeWords({
  name,
  code,
  own,
  formerNames,
}: Required<Pick<KnownProject, 'own' | 'code'>> & KnownProject): string {
  const former = formerNames.map((one) => `«${one.name}»`).join(', ');
  const said = [
    `code «${code}»`,
    `start ${own.start}`,
    ...(own.deadline === null ? [] : [`deadline ${own.deadline}`]),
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
 * The project made beside those known, and the first line of its history, checked.
 *
 * @throws RefusedError with the reason the form shows, a FieldRefusedError when one field is at fault.
 */
export function madeProject(
  known: readonly KnownProject[],
  asked: ProjectAsked,
  making: ProjectMaking,
): ChangedProject {
  const { change, people, projects, keptUnder, starts, address, at } = making;
  const problem = reasonProblem(change, people);
  if (problem !== null) throw new RefusedError(problem);
  const name = asked.name.trim();
  const said = asked.formerNames.map((former) => ({ name: former.trim(), until: null }));
  const formerNames = formerBeside(name, said);
  const own = daysChecked(asked);
  const held = { id: UNMADE, name, sources: [], formerNames: [], own };
  const beside = { held, others: known, projects, keptUnder, starts };
  const isTaken = (said: string): boolean => claimRefusal({ field: 'code', said }, beside) !== null;
  const code = codeSaid(asked.code) ?? keyFor({ name, address }, { has: isTaken });
  const claims = [
    { field: 'name', said: name } as const,
    { field: 'code', said: code } as const,
    ...formerNames.map((former) => ({ field: 'formerNames', said: former.name }) as const),
  ];
  refuseNaming(claims, formerNames.length, beside);
  const id = freeId(idWords(name), known, keptUnder);
  const project = { ...held, id, code, formerNames };
  return { project, step: logged({ ...change, summary: madeWords(project) }, at) };
}
