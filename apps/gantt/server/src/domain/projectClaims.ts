// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Whether a name or a code a project would newly have is free: another project may have it, and a name may read as an
 * id that is another project's or that records are kept under.
 *
 * @security one who sees only some projects - a name that reads as the id of another project or as one a former name of
 * another gives, or that reads as an id the project does not have yet and the name of another now reads as, or payments
 * or procurements are kept under, is refused; a refusal names the project that holds the name or the id only to one who
 * sees it
 */
import type { Access, ProjectNaming } from '@vikha/domain';
import { idRead, idsOf, isCalled } from './projectNames.ts';
import type { KnownProject } from './projects.ts';
import { isProjectReached } from './seen.ts';

/** A name or a code the project would newly have, and the field it was sent in. */
export interface Claim {
  readonly field: keyof ProjectNaming;
  readonly said: string;
}

/** What a claim is checked against: the project it is for, the others, and what its person may take. */
export interface ClaimedBeside {
  readonly held: KnownProject;
  readonly others: readonly KnownProject[];
  /** The projects the person sees. */
  readonly projects: Access['projects'];
  /** The project ids payments and procurements, deleted ones included, are kept under, as they are kept. */
  readonly keptUnder: ReadonlySet<string>;
}

/** The first of these projects the person sees, by its name; «another project» when they see none of them. */
function toldAs(holders: readonly KnownProject[], projects: Access['projects']): string {
  const seen = holders.find(({ id }) => isProjectReached(projects, id));
  return seen === undefined ? 'another project' : `«${seen.name}»`;
}

/** Why the name or the code is taken by one of the others; null when it is free. */
function takenProblem({ said }: Claim, { others, projects }: ClaimedBeside): string | null {
  const holders = others.filter((other) => isCalled(other, said));
  return holders.length === 0 ? null : `«${said}» is taken by ${toldAs(holders, projects)}`;
}

/** Why one who does not see every project may not give the name, by the id it reads as; null when they may. */
function addressProblem({ field, said }: Claim, { held, others, projects, keptUnder }: ClaimedBeside): string | null {
  const id = field === 'code' ? null : idRead(said);
  if (id === null || isProjectReached(projects, null)) return null;
  const isOwn = idsOf(held).includes(id);
  const holders = others.filter((other) => idsOf(other).includes(id) || (!isOwn && idRead(other.name) === id));
  const isFree = isOwn || !keptUnder.has(id);
  return holders.length === 0 && isFree ? null : `«${said}» would share its address with ${toldAs(holders, projects)}`;
}

/** Why the project may not newly have this name or code beside the others; null when it may. */
export function claimProblem(claim: Claim, beside: ClaimedBeside): string | null {
  return takenProblem(claim, beside) ?? addressProblem(claim, beside);
}
