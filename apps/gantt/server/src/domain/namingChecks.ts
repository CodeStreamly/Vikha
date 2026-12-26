// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What a project may be called, whether it is made or changed: the shape of a name and a code, how many former names
 * it takes, and that each is free (`projectClaims.ts`).
 */
import type { FormerName } from '@vikha/domain';
import { claimRefusal, type Claim, type ClaimedBeside } from './projectClaims.ts';
import { isSameName } from './projectNames.ts';
import { FieldRefusedError } from './recording.ts';
import { filled } from './values.ts';

/** The longest name a project takes. */
const MAX_NAME = 200;

/** The most former names a project takes. */
const MAX_FORMER = 100;

/** A project's code as kept: letters and digits, with a dash or an underscore inside or at its end. */
const CODE = /^[\p{L}\p{N}][\p{L}\p{N}_-]{0,9}$/u;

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

/** What is wrong with the name or the code itself; null when nothing is. */
function shapeProblem({ field, said }: Claim): string | null {
  if (field === 'code') return CODE.test(said) ? null : 'the code takes 1 to 10 letters and digits, with no spaces';
  return said === '' || said.length > MAX_NAME ? 'a name takes 1 to 200 characters' : null;
}

/**
 * Refuse a naming the project cannot take: what it would newly be called, and how many former names it would have.
 *
 * @throws FieldRefusedError naming the field.
 */
export function refuseNaming(claims: readonly Claim[], former: number, beside: ClaimedBeside): void {
  for (const claim of claims) {
    const problem = shapeProblem(claim);
    const refusal = problem === null ? claimRefusal(claim, beside) : new FieldRefusedError(claim.field, problem);
    if (refusal !== null) throw refusal;
  }
  if (former > Math.max(MAX_FORMER, beside.held.formerNames.length)) {
    throw new FieldRefusedError('formerNames', 'a project takes up to 100 former names');
  }
}
