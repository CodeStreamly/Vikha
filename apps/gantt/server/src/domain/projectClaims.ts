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
import { NameTakenError } from './namingRefusals.ts';
import { idRead, idsOf, isCalled } from './projectNames.ts';
import type { KnownProject } from './projects.ts';
import { FieldRefusedError } from './recording.ts';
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

/** The first of these projects the person sees; undefined when they see none of them. */
function seenOf(holders: readonly KnownProject[], projects: Access['projects']): KnownProject | undefined {
  return holders.find(({ id }) => isProjectReached(projects, id));
}

/** The refusal of a name or a code one of the others has or had; null when it is free. */
function takenRefusal({ field, said }: Claim, { others, projects }: ClaimedBeside): FieldRefusedError | null {
  const holders = others.filter((other) => isCalled(other, said));
  if (holders.length === 0) return null;
  const seen = seenOf(holders, projects);
  const holder = seen && { name: seen.name, isFormer: !isCalled({ ...seen, formerNames: [] }, said) };
  return new NameTakenError(field, said, holder ?? null);
}

/** The refusal of a name one who does not see every project may not give, by the id it reads as; null when they may. */
function addressRefusal(
  { field, said }: Claim,
  { held, others, projects, keptUnder }: ClaimedBeside,
): FieldRefusedError | null {
  const id = field === 'code' ? null : idRead(said);
  if (id === null || isProjectReached(projects, null)) return null;
  const isOwn = idsOf(held).includes(id);
  const holders = others.filter((other) => idsOf(other).includes(id) || (!isOwn && idRead(other.name) === id));
  if (holders.length === 0 && (isOwn || !keptUnder.has(id))) return null;
  const seen = seenOf(holders, projects);
  const whose = seen === undefined ? 'another project' : `«${seen.name}»`;
  return new FieldRefusedError(field, `«${said}» would share its address with ${whose}`);
}

/** The refusal of a name or a code the project may not newly have beside the others; null when it may. */
export function claimRefusal(claim: Claim, beside: ClaimedBeside): FieldRefusedError | null {
  return takenRefusal(claim, beside) ?? addressRefusal(claim, beside);
}
