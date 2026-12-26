// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Where a name is a way in (#379, #768): on the copy's own machine, but not at the address of a workspace entered by its
 * owner's account alone; and what the sign-in offers there.
 *
 * @security every request of a person known by a name - a workspace that has its owner's account is opened by none
 */
import { NAME_WAY } from '../application/entry.ts';
import type { SignInService } from '../application/signIn.ts';
import type { Ctx } from './answering.ts';
import { isLocalCopy } from './hosts.ts';
import type { Services, ServedWorkspaces } from './services.ts';

/** The reason of a refusal of a name where an account alone enters, for the page's own words. */
export const ACCOUNT_ONLY = 'account-only';

/** Whether a name may enter where the request came: asked anew each time, as the copy's sign-in stands. */
export async function isNameWay(c: Ctx, served: ServedWorkspaces): Promise<boolean> {
  if (!isLocalCopy(c)) return false;
  const at = c.get('at');
  const services = at === undefined ? null : await served.of(at.id);
  return services === null || !(await services.team.isByAccountAlone());
}

/** The ways in the request may use, with the names entered where a name is one. */
export async function offeredHere(
  c: Ctx,
  { signIn, services, served }: { signIn: SignInService | null; services: Services; served: ServedWorkspaces },
): Promise<{ readonly ways: readonly string[]; readonly names?: readonly string[] }> {
  const ways = signIn?.ways() ?? [];
  if (!(await isNameWay(c, served))) return { ways };
  return { ways: [...ways, NAME_WAY], names: await services.entry.known() };
}
