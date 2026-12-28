// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Changing a project in Vikha: its name, its code and the names it had, and the days of one made in Vikha itself.
 *
 * @remarks
 * What was before is read from the project as kept and what changed is told by the server, never taken from the page.
 * A renamed project keeps its old name among those it had, so a record under that name still finds it, unless another
 * project has or had the name or the id it reads as, or its person may not give it that name; the history says the old
 * name either way, and that it was not kept. A name put back keeps every name the project was called by since. A name or
 * a code another project has, or a name it had, is refused; one the project itself already has or had is not asked about again, so two
 * projects that came from their sources under one name can still be changed.
 *
 * The code of a project kept in Vikha is the key its tasks are numbered by: once it has one it is changed and never taken
 * away, and a line of the history from before it had one puts back all but the key.
 *
 * @security one who sees only some projects - gives theirs no name that reads as an id another project has, its former
 * names give or its name now reads as, nor one payments or procurements are kept under (`projectClaims.ts`); the name
 * a project leaves is held to the same
 */
import type { FormerName, IsoDate, ProjectBefore, ProjectChange, ProjectDays, ProjectNaming } from '@vikha/domain';
import { codeSaid, formerBeside, refuseNaming } from './namingChecks.ts';
import { daysAsked } from './ownDays.ts';
import { claimRefusal, type Claim, type ClaimedBeside } from './projectClaims.ts';
import { KeyShapeError, StepGoneError } from './namingRefusals.ts';
import { isKey, projectKey } from './projectKeys.ts';
import { canKeepName, isAmong, isCalled, isSameName } from './projectNames.ts';
import type { KnownProject, ProjectStep } from './projects.ts';
import { logged, reasonProblem, RefusedError } from './recording.ts';
import { changesOf } from './projectWords.ts';

/** Why the history says a name was remembered: the payment's own reason stays with those who see its money. */
const REMEMBERED = 'Remembered as a payment under this name was assigned to the project';

/** What the page changes of a project: of what it is called, the former names whole, and of an own one's days. */
interface PartsAsked extends Readonly<Partial<ProjectDays>> {
  readonly name?: string;
  readonly code?: string | null;
  readonly formerNames?: readonly string[];
}

/** What the page asks for: what it changes; or the line to go back before. */
export type NamingAsked = PartsAsked | { readonly step: number };

/**
 * A change of a project and what it is checked against: the plan's people, the projects its person sees, the ids
 * records are kept under, the starts of the tasks' keys, and now.
 */
export interface ProjectChanging extends Pick<ClaimedBeside, 'projects' | 'keptUnder' | 'starts'> {
  readonly change: Omit<ProjectChange, 'summary'>;
  readonly people: ReadonlySet<string>;
  readonly today: IsoDate;
  /** Now to the minute, as the line of the history is marked. */
  readonly at: string;
}

/** A project, and the others. */
type PickedOut = readonly [KnownProject, readonly KnownProject[]];

/** The project to keep, and the line its history gets. */
export interface ChangedProject {
  readonly project: KnownProject;
  readonly step: ProjectStep;
}

/** What the project is called now, with an own one's days. */
function stateOf({ name, code, formerNames, own }: KnownProject): ProjectBefore {
  return { name, code: code ?? null, formerNames: [...formerNames], ...own };
}

/** The name a renamed project leaves, with today; none when it may not keep it beside the others, or by its person. */
function leftBy(beside: ClaimedBeside, today: IsoDate): FormerName[] {
  const { held, others } = beside;
  const isKept =
    canKeepName(held, held.name, others) && claimRefusal({ field: 'formerNames', said: held.name }, beside) === null;
  return isKept ? [{ name: held.name, until: today }] : [];
}

/** The names the project had once it is called `name`: these, but for its name now, and the one it leaves if renamed. */
function formerOf(held: string, { name, formerNames }: ProjectNaming, left: readonly FormerName[]): FormerName[] {
  return formerBeside(name, [...formerNames.filter((former) => !isSameName(former.name, held)), ...left]);
}

/** The former names asked for, each as the project holds it, or with no day when it is given by hand. */
function saidOf(held: KnownProject, asked: readonly string[]): FormerName[] {
  return asked.map((said) => {
    return held.formerNames.find(({ name }) => isSameName(name, said)) ?? { name: said.trim(), until: null };
  });
}

/**
 * What the project was before the line of its history at this place, and when that line was written.
 *
 * @throws StepGoneError when its history has no such line, or the line made the project.
 */
function lineBefore(held: KnownProject, step: number): Required<Pick<ProjectStep, 'at' | 'before'>> {
  const { at, before } = held.log?.[step] ?? {};
  if (at === undefined || before === undefined) throw new StepGoneError();
  return { at, before };
}

/**
 * The code asked for.
 *
 * @throws KeyShapeError when none is asked for and the project has a key.
 */
function codeAsked(held: KnownProject, asked: string | null): string | null {
  const code = codeSaid(asked);
  if (code === null && projectKey(held) !== null) throw new KeyShapeError();
  return code;
}

/** The code the project has once it is as it was with this one: the key it has now when it had none then. */
function codeRestored(held: KnownProject, before: string | null): string | null {
  return before !== null && isKey(before) ? before : (projectKey(held) ?? before);
}

/** What the project is to be, whole, and the words its summary starts with. */
function askedOf(beside: ClaimedBeside, asked: NamingAsked, today: IsoDate): readonly [ProjectBefore, string] {
  const { held } = beside;
  const left = leftBy(beside, today);
  if ('step' in asked) {
    const { at, before } = lineBefore(held, asked.step);
    const since = held.formerNames.filter(({ until }) => until !== null);
    const formerNames = formerOf(held.name, { ...before, formerNames: [...before.formerNames, ...since] }, left);
    const code = codeRestored(held, before.code);
    return [{ ...held.own, ...before, code, formerNames }, `Restored as before ${at.replace('T', ' ')}`];
  }
  const now = stateOf(held);
  const name = (asked.name ?? now.name).trim();
  const code = asked.code === undefined ? now.code : codeAsked(held, asked.code);
  const formerNames = asked.formerNames === undefined ? now.formerNames : saidOf(held, asked.formerNames);
  const former = formerOf(held.name, { name, code, formerNames }, left);
  return [{ name, code, formerNames: former, ...daysAsked(held, asked) }, 'Project changed'];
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

/**
 * The project with this id among these, and the others.
 *
 * @throws RefusedError when none of them has it.
 */
export function pickedOut(projects: readonly KnownProject[], id: string | null): PickedOut {
  const held = projects.find((project) => project.id === id);
  if (held === undefined) throw new RefusedError('the plan has no such project');
  return [held, projects.filter((project) => project !== held)];
}

/** Who remembers a name, and what it is checked against. */
export type Remembering = Omit<ProjectChanging, 'change' | 'starts'> & { readonly by: string };

/**
 * The project with this name among those it had, as given by hand, and the line its history gets; null when it is
 * already called so.
 *
 * @throws RefusedError as `changedProject` does.
 */
export function remembered(
  [held, others]: PickedOut,
  name: string,
  { by, ...changing }: Remembering,
): ChangedProject | null {
  if (isCalled(held, name)) return null;
  const change = { action: 'project.edit', by, comment: REMEMBERED } as const;
  const formerNames = [...held.formerNames.map((former) => former.name), name];
  return changedProject([held, others], { formerNames }, { ...changing, starts: [], change });
}

/**
 * The project as this change leaves it among the others, and the line its history gets, checked.
 *
 * @throws RefusedError with the reason the form shows, a FieldRefusedError when one field is at fault.
 */
export function changedProject(among: PickedOut, asked: NamingAsked, changing: ProjectChanging): ChangedProject {
  const [held, others] = among;
  const { change, people, projects, keptUnder, starts, today, at } = changing;
  const problem = reasonProblem(change, people);
  if (problem !== null) throw new RefusedError(problem);
  const beside = { held, others, projects, keptUnder, starts };
  const [next, heading] = askedOf(beside, asked, today);
  refuseNaming(claimsOf(held, next), next.formerNames.length, beside);
  const before = stateOf(held);
  const changes = changesOf(before, next);
  if (changes.length === 0) throw new RefusedError('Nothing to change: the project is already called so.');
  const step = { ...logged({ ...change, summary: `${heading}: ${changes.join('; ')}` }, at), before };
  const { id, sources, log = [] } = held;
  const { name, code, formerNames, start, deadline = null } = next;
  const own = start === undefined ? {} : { own: { start, deadline } };
  return { project: { id, name, sources, formerNames, ...(code === null ? {} : { code }), ...own, log }, step };
}
