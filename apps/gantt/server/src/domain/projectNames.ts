// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What two project names are compared by, and the id a name reads as.
 *
 * @remarks
 * Names and codes are compared by their letters and digits of any script, the case ignored. An id is made of Latin
 * letters and digits alone, so two names that are not one name may read as one id.
 */
import { filled } from './values.ts';

/** The id of a project whose name has no Latin letter and no digit. */
const NAMELESS = 'none';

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
