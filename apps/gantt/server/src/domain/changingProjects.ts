// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Changing what a project is called in Vikha: its name, its code and the names it had.
 *
 * @remarks
 * What was before is read from the project as kept and what changed is told by the server, never taken from the page.
 * A renamed project always keeps its old name among those it had, so a record under that name still finds it. A name
 * or a code another project has, or a name it had, is refused; one the project itself already has or had is not asked
 * about again, so two projects that came from their sources under one name can still be changed.
 *
 * @security one who sees only some projects - a refusal names the project that holds a name only to one who sees it
 */
import type { Access, FormerName, IsoDate, ProjectChange, ProjectNaming } from '@vikha/domain';
import { isSameName, type KnownProject, type ProjectStep } from './projects.ts';
import { FieldRefusedError, logged, reasonProblem, RefusedError } from './recording.ts';
import { isProjectReached } from './seen.ts';
import { filled } from './values.ts';

/** The longest name a project takes. */
const MAX_NAME = 200;

/** The most former names a project takes. */
const MAX_FORMER = 100;

/** Why the history says a name was remembered: the payment's own reason stays with those who see its money. */
const REMEMBERED = 'Remembered as a payment under this name was assigned to the project';

/** A project's code as kept: letters and digits, with a dash or an underscore inside or at its end. */
const CODE = /^[\p{L}\p{N}][\p{L}\p{N}_-]{0,9}$/u;

/** What the page asks for: what it changes of the naming, the former names whole; or the line to go back before. */
export type NamingAsked =
  | { readonly name?: string; readonly code?: string | null; readonly formerNames?: readonly string[] }
  | { readonly step: number };

/** A change of a project and what it is checked against: the plan's people, the projects its person sees, and now. */
export interface ProjectChanging {
  readonly change: ProjectChange;
  readonly people: ReadonlySet<string>;
  readonly projects: Access['projects'];
  readonly today: IsoDate;
  /** Now to the minute, as the line of the history is marked. */
  readonly at: string;
}

/** The project to keep, and the line its history gets. */
export interface ChangedProject {
  readonly project: KnownProject;
  readonly step: ProjectStep;
}

/** A name or a code the project would newly have, and the field it was sent in. */
interface Claim {
  readonly field: keyof ProjectNaming;
  readonly said: string;
}

/** What the project is called now. */
function namingOf({ name, code, formerNames }: KnownProject): ProjectNaming {
  return { name, code: code ?? null, formerNames: [...formerNames] };
}

/** Whether one of these is this name. */
function isAmong(names: readonly FormerName[], said: string): boolean {
  return names.some(({ name }) => isSameName(name, said));
}

/**
 * The names the project had once it is called `name`: these, but for its name now, which joins them with today when it
 * is another.
 */
function formerOf({ name: held }: KnownProject, { name, formerNames }: ProjectNaming, today: IsoDate): FormerName[] {
  const left = isSameName(held, name) ? [] : [{ name: held, until: today }];
  return [...formerNames.filter((former) => !isSameName(former.name, held)), ...left]
    .filter((former) => !isSameName(former.name, name))
    .filter((former, at, all) => all.findIndex((one) => isSameName(one.name, former.name)) === at);
}

/** The former names asked for, each as the project holds it, or with no day when it is given by hand. */
function saidOf(held: KnownProject, asked: readonly string[]): FormerName[] {
  return asked.map((said) => {
    return held.formerNames.find(({ name }) => isSameName(name, said)) ?? { name: said.trim(), until: null };
  });
}

/**
 * What the project was called before the line of its history at this place, and when that line was written.
 *
 * @throws RefusedError when its history has no such line.
 */
function lineBefore(held: KnownProject, step: number): ProjectStep {
  const line = held.log?.[step];
  if (line === undefined) throw new RefusedError('The history has no such line: there is nothing to restore.');
  return line;
}

/** What the project is to be called, whole, and the words its summary starts with. */
function askedOf(held: KnownProject, asked: NamingAsked, today: IsoDate): readonly [ProjectNaming, string] {
  if ('step' in asked) {
    const { at, before } = lineBefore(held, asked.step);
    return [before, `Restored as before ${at.replace('T', ' ')}`];
  }
  const now = namingOf(held);
  const name = (asked.name ?? now.name).trim();
  const code = asked.code === undefined ? now.code : filled(asked.code?.trim().toUpperCase());
  const formerNames = asked.formerNames === undefined ? now.formerNames : saidOf(held, asked.formerNames);
  return [{ name, code, formerNames: formerOf(held, { name, code, formerNames }, today) }, 'Project changed'];
}

/** The names and the code the project does not have yet, nor had. */
function claimsOf(held: KnownProject, { name, code, formerNames }: ProjectNaming): Claim[] {
  const had = [{ name: held.name, until: null }, ...held.formerNames];
  const fresh = formerNames.filter((former) => !isAmong(had, former.name));
  return [
    ...(name === held.name ? [] : [{ field: 'name', said: name } as const]),
    ...(code === null || code === held.code ? [] : [{ field: 'code', said: code } as const]),
    ...fresh.map((former) => ({ field: 'formerNames', said: former.name }) as const),
  ];
}

/** What is wrong with the name or the code itself; null when nothing is. */
function shapeProblem({ field, said }: Claim): string | null {
  if (field === 'code') return CODE.test(said) ? null : 'the code takes 1 to 10 letters and digits, with no spaces';
  return said === '' || said.length > MAX_NAME ? 'a name takes 1 to 200 characters' : null;
}

/** Whether the project is called this, by its name or its code, or was. */
function isCalled({ name, code, formerNames }: KnownProject, said: string): boolean {
  return isSameName(name, said) || (code !== undefined && isSameName(code, said)) || isAmong(formerNames, said);
}

/** Why the name or the code is taken by one of these projects; null when it is free. */
function takenProblem({ said }: Claim, others: readonly KnownProject[], projects: Access['projects']): string | null {
  const holders = others.filter((other) => isCalled(other, said));
  if (holders.length === 0) return null;
  const seen = holders.find(({ id }) => isProjectReached(projects, id));
  return seen === undefined ? `«${said}» is taken by another project` : `«${said}» is taken by «${seen.name}»`;
}

/**
 * Refuse a naming the project cannot take.
 *
 * @throws FieldRefusedError naming the field.
 */
function checked(held: KnownProject, next: ProjectNaming, taken: (claim: Claim) => string | null): void {
  for (const claim of claimsOf(held, next)) {
    const problem = shapeProblem(claim) ?? taken(claim);
    if (problem !== null) throw new FieldRefusedError(claim.field, problem);
  }
  if (next.formerNames.length > Math.max(MAX_FORMER, held.formerNames.length)) {
    throw new FieldRefusedError('formerNames', 'a project takes up to 100 former names');
  }
}

/** The former names of the first that are not the same in the second, as the summary lists them. */
function namesBeside(names: readonly FormerName[], others: readonly FormerName[]): string {
  const more = names.filter(({ name, until }) => !others.some((one) => one.name === name && one.until === until));
  return more.map(({ name }) => `«${name}»`).join(', ');
}

/** What changed from the first naming to the second, in words. */
function changesOf(was: ProjectNaming, is: ProjectNaming): string[] {
  const code = (naming: ProjectNaming): string => (naming.code === null ? 'none' : `«${naming.code}»`);
  const added = namesBeside(is.formerNames, was.formerNames);
  const removed = namesBeside(was.formerNames, is.formerNames);
  return [
    ...(is.name === was.name ? [] : [`name «${was.name}» → «${is.name}»`]),
    ...(is.code === was.code ? [] : [`code ${code(was)} → ${code(is)}`]),
    ...(added === '' ? [] : [`former names added: ${added}`]),
    ...(removed === '' ? [] : [`former names removed: ${removed}`]),
  ];
}

/**
 * The project with this id among these, and the others.
 *
 * @throws RefusedError when none of them has it.
 */
export function pickedOut(
  projects: readonly KnownProject[],
  id: string | null,
): readonly [KnownProject, readonly KnownProject[]] {
  const held = projects.find((project) => project.id === id);
  if (held === undefined) throw new RefusedError('the plan has no such project');
  return [held, projects.filter((project) => project !== held)];
}

/** Who remembers a name, and what it is checked against. */
export type Remembering = Omit<ProjectChanging, 'change'> & { readonly by: string };

/**
 * The project with this name among those it had, as given by hand, and the line its history gets; null when it is
 * already called so.
 *
 * @throws RefusedError as `changedProject` does.
 */
export function remembered(
  [held, others]: readonly [KnownProject, readonly KnownProject[]],
  name: string,
  { by, ...changing }: Remembering,
): ChangedProject | null {
  if (isCalled(held, name)) return null;
  const change = { action: 'project.edit', by, comment: REMEMBERED, summary: '' } as const;
  const formerNames = [...held.formerNames.map((former) => former.name), name];
  return changedProject([held, others], { formerNames }, { ...changing, change });
}

/**
 * The project as this change leaves it among the others, and the line its history gets, checked.
 *
 * @throws RefusedError with the reason the form shows, a FieldRefusedError when one field is at fault.
 */
export function changedProject(
  [held, others]: readonly [KnownProject, readonly KnownProject[]],
  asked: NamingAsked,
  changing: ProjectChanging,
): ChangedProject {
  const { change, people, projects, today, at } = changing;
  const problem = reasonProblem(change, people);
  if (problem !== null) throw new RefusedError(problem);
  const [next, heading] = askedOf(held, asked, today);
  checked(held, next, (claim) => takenProblem(claim, others, projects));
  const before = namingOf(held);
  const changes = changesOf(before, next);
  if (changes.length === 0) throw new RefusedError('Nothing to change: the project is already called so.');
  const step = { ...logged({ ...change, summary: `${heading}: ${changes.join('; ')}` }, at), before };
  const { id, sources, log = [] } = held;
  const { name, code, formerNames } = next;
  return { project: { id, name, sources, formerNames, ...(code === null ? {} : { code }), log }, step };
}
