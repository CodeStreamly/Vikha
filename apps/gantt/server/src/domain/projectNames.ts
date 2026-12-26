// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What two project names are compared by, the id a name reads as, and whether a project may keep the name it leaves.
 *
 * @remarks
 * Names and codes are compared by their letters and digits of any script, the case ignored. An id is made of Latin
 * letters and digits alone, so two names that are not one name may read as one id.
 */
import type { FormerName } from '@vikha/domain';
import { filled } from './values.ts';

/** A project by all it is told by: its id on the chart, its name now, its code and the names it had. */
export interface NamedProject {
  readonly id: string;
  readonly name: string;
  /** Its short code, when it was given one. */
  readonly code?: string;
  readonly formerNames: readonly FormerName[];
}

/** The id of a project whose name has no Latin letter and no digit: no name reads as it ({@link idRead}). */
export const NAMELESS = 'none';

/**
 * A project's first id, in the page's address: «Acme — Website» is `acmewebsite`.
 *
 * @remarks
 * Letters and digits only: the design system reads the address with `#/<view>/<[a-z0-9]+>`, so a «-» would lose the
 * project.
 */
export function slug(name: string): string {
  return filled(name.toLowerCase().replace(/[^a-z0-9]/g, '')) ?? NAMELESS;
}

/** The id this name tells a project by; null when it reads as the one all names with no Latin letter or digit share. */
export function idRead(name: string): string | null {
  const id = slug(name);
  return id === NAMELESS ? null : id;
}

/** What two names are compared by; a name of signs alone is compared as it is. */
function keyOf(name: string): string {
  const letters = name
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]/gu, '');
  return filled(letters) ?? name.trim();
}

/** Whether the two are one name, or one code. */
export function isSameName(one: string, other: string): boolean {
  return keyOf(one) === keyOf(other);
}

/** Whether one of these is this name. */
export function isAmong(names: readonly FormerName[], said: string): boolean {
  return names.some(({ name }) => isSameName(name, said));
}

/** Whether the project is called this, by its name or its code, or was. */
export function isCalled({ name, code, formerNames }: NamedProject, said: string): boolean {
  return isSameName(name, said) || (code !== undefined && isSameName(code, said)) || isAmong(formerNames, said);
}

/** The ids payments and procurements may have been kept under when the project had its former names. */
export function idsBefore({ formerNames }: NamedProject): string[] {
  return formerNames.flatMap(({ name }) => idRead(name) ?? []);
}

/** Every id the project's payments and procurements may be kept under: its own, and those its former names give. */
export function idsOf(project: NamedProject): readonly string[] {
  return [project.id, ...idsBefore(project)];
}

/**
 * Whether the project may keep, among the names it had, one it leaves: no other is or was called so, and the id the
 * name reads as, if any, is one the project already has, or one no other has.
 */
export function canKeepName(project: NamedProject, left: string, others: readonly NamedProject[]): boolean {
  if (others.some((other) => isCalled(other, left))) return false;
  const id = idRead(left) ?? project.id;
  return idsOf(project).includes(id) || !others.some((other) => idsOf(other).includes(id));
}
