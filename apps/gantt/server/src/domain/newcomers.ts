// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The person a workspace is made for, and the card that puts them on its team.
 */
import { mailboxOf } from './enteredNames.ts';
import type { TeamPerson } from './team.ts';

/** The person a workspace is made for: their id at the sign-in server, email and name. */
export interface Newcomer {
  readonly id: string;
  readonly email: string;
  readonly name: string;
}

/**
 * The person's card on a team, known by this address of theirs, in lower case: by their account's id.
 *
 * @remarks
 * One known by a name has only the address made for it, which is nobody's mailbox and is told to nobody; the part
 * before its `@` is their id.
 */
export function cardOf({ id, name }: Newcomer, email: string): TeamPerson {
  return { name, account: mailboxOf(email) === null ? email.slice(0, email.indexOf('@')) : id, email };
}
