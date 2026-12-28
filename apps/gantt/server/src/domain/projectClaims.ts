// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Whether a name or a code a project would newly have is free: another project may have it, and a name may read as an
 * id that is another project's or that records are kept under.
 *
 * @remarks
 * A code that is the key of a project kept in Vikha is free only where no other project's tasks have or had it before
 * their numbers either.
 *
 * @security one who sees only some projects - a name that reads as the id of another project or as one a former name of
 * another gives, or that reads as an id the project does not have yet and the name of another now reads as, or payments
 * or procurements are kept under, is refused; a refusal names the project that holds the name or the id only to one who
 * sees it
 */
import type { Access, ProjectNaming } from '@vikha/domain';
import { NameTakenError } from './namingRefusals.ts';
import { idRead, idsOf, isCalled } from './projectNames.ts';
import type { StartHeld } from './projectKeys.ts';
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
  /** What the keys of tasks start with, those they had too, and the project each start is of. */
  readonly starts: readonly StartHeld[];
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

/** The refusal of a name that reads as an id of another project, named when the person sees it. */
function sharedRefusal({ field, said }: Claim, seen: KnownProject | undefined): FieldRefusedError {
  const whose = seen === undefined ? 'another project' : `«${seen.name}»`;
  return new FieldRefusedError(field, `«${said}» would share its address with ${whose}`);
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
  return sharedRefusal({ field, said }, seenOf(holders, projects));
}

/**
 * The refusal of a former name typed for a project made in Vikha that reads as an id of another; null when it may be
 * had.
 *
 * @remarks
 * A project of the task source is told by the id its name makes: one of ours that had the same id would push it onto a
 * new one, and what is kept under its own would stay behind.
 */
function pushingRefusal({ field, said }: Claim, { held, others, projects }: ClaimedBeside): FieldRefusedError | null {
  const id = field === 'formerNames' && held.own !== undefined ? idRead(said) : null;
  const holders = others.filter((other) => id !== null && idsOf(other).includes(id));
  return holders.length === 0 ? null : sharedRefusal({ field, said }, seenOf(holders, projects));
}

/** The refusal of a key other projects' tasks have or had; null when it is free, and for a project of a tracker. */
function keyRefusal({ field, said }: Claim, { held, others, projects, starts }: ClaimedBeside): NameTakenError | null {
  if (field !== 'code' || held.own === undefined) return null;
  const holders = starts.filter(({ start, project }) => start === said && project !== held.id);
  if (holders.length === 0) return null;
  const ids = new Set(holders.map(({ project }) => project));
  const seen = seenOf(
    others.filter(({ id }) => ids.has(id)),
    projects,
  );
  return new NameTakenError(
    field,
    said,
    seen === undefined ? null : { name: seen.name, isFormer: seen.own !== undefined },
  );
}

/** The refusal of a name or a code the project may not newly have beside the others; null when it may. */
export function claimRefusal(claim: Claim, beside: ClaimedBeside): FieldRefusedError | null {
  return (
    takenRefusal(claim, beside) ??
    keyRefusal(claim, beside) ??
    addressRefusal(claim, beside) ??
    pushingRefusal(claim, beside)
  );
}
