// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The addresses a workspace's owner is known by: the one that owns it and, where they entered it by a name, the one of
 * their account beside it (#237).
 *
 * @remarks
 * By either they are one person, its owner.
 */
import { memberByEmail, type Team } from './team.ts';

/** A workspace's owner by their addresses, lower case, as its settings keep them. */
export interface OwnerAddresses {
  readonly owner?: string | null | undefined;
  readonly ownerAccount?: string | undefined;
}

/** The address this person, by their email in any case, is one by in the workspace: its owner's, by their account too. */
export function knownAs({ owner, ownerAccount }: OwnerAddresses, email: string): string {
  const address = email.toLowerCase();
  return address === ownerAccount ? (owner ?? address) : address;
}

/** The place the team gives this person: by the address they are known by, the owner else by their account's. */
export function placeOf(team: Team, of: OwnerAddresses, email: string): string | null {
  const known = knownAs(of, email);
  const isOwner = known === of.owner;
  const account = isOwner ? of.ownerAccount : undefined;
  return memberByEmail(team, known) ?? (account === undefined ? null : memberByEmail(team, account));
}
