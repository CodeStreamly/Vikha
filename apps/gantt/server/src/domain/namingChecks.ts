// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What a project may be called, whether it is made or changed: the shape of a name and a code, how many former names
 * it takes, and that each is free (`projectClaims.ts`).
 *
 * @security what somebody asks a project to be called - a name or a code another project has is refused in words that
 * tell of that project only to one who sees it
 */
import type { FormerName } from '@vikha/domain';
import { KeyShapeError } from './namingRefusals.ts';
import { claimRefusal, type Claim, type ClaimedBeside } from './projectClaims.ts';
import { isKey } from './projectKeys.ts';
import { isSameName } from './projectNames.ts';
import type { KnownProject } from './projects.ts';
import { FieldRefusedError } from './recording.ts';
import { filled } from './values.ts';

/** The longest name a project takes. */
const MAX_NAME = 200;

/** The most former names a project takes. */
const MAX_FORMER = 100;

/** The longest code a project takes. */
const MAX_CODE = 10;

/** The code of a project a tracker names: letters and digits, with a dash or an underscore inside or at its end. */
const CODE = /^[\p{L}\p{N}][\p{L}\p{N}_-]{0,9}$/u;

/** The code a tracker's project gets of its key there: as much of it as a code takes; null when that is no code. */
export function codeOfKey(key: string): string | null {
  const code = key.slice(0, MAX_CODE);
  return CODE.test(code) ? code : null;
}

/** The code as kept: in capitals; null when none is said. */
export function codeSaid(code: string | null): string | null {
  return filled(code?.trim().toUpperCase());
}

/** These former names of a project called `name`: each once, and none that is its name. */
export function formerBeside(name: string, formerNames: readonly FormerName[]): FormerName[] {
  return formerNames
    .filter((former) => !isSameName(former.name, name))
    .filter((former, at, all) => all.findIndex((one) => isSameName(one.name, former.name)) === at);
}

/** The refusal of the code itself, a key when the project is kept in Vikha; null when nothing is wrong with it. */
function codeRefusal(said: string, { own }: KnownProject): FieldRefusedError | null {
  if (own !== undefined) return isKey(said) ? null : new KeyShapeError();
  if (CODE.test(said)) return null;
  return new FieldRefusedError('code', 'the code takes 1 to 10 letters and digits, with no spaces');
}

/** The refusal of the name or the code itself; null when nothing is wrong with it. */
function shapeRefusal({ field, said }: Claim, held: KnownProject): FieldRefusedError | null {
  if (field === 'code') return codeRefusal(said, held);
  const isShaped = said !== '' && said.length <= MAX_NAME;
  return isShaped ? null : new FieldRefusedError(field, 'a name takes 1 to 200 characters');
}

/**
 * Refuse a naming the project cannot take: what it would newly be called, and how many former names it would have.
 *
 * @throws FieldRefusedError naming the field.
 */
export function refuseNaming(claims: readonly Claim[], former: number, beside: ClaimedBeside): void {
  for (const claim of claims) {
    const refusal = shapeRefusal(claim, beside.held) ?? claimRefusal(claim, beside);
    if (refusal !== null) throw refusal;
  }
  if (former > Math.max(MAX_FORMER, beside.held.formerNames.length)) {
    throw new FieldRefusedError('formerNames', 'a project takes up to 100 former names');
  }
}
