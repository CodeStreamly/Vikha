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
 * The name others are told of the person: the one their account gives or, where it gives their address for one, the part
 * before its `@`.
 *
 * @security the address of a person - a name goes to everybody who sees the plan, an address to those who see people's
 */
export function calledBy({ name, email }: Pick<Newcomer, 'name' | 'email'>): string {
  return name.toLowerCase() === email.toLowerCase() ? name.slice(0, name.indexOf('@')) : name;
}

/**
 * The person's card on a team, known by this address of theirs, in lower case: by their account's id.
 *
 * @remarks
 * One known by a name has only the address made for it, which is nobody's mailbox and is told to nobody; the part
 * before its `@` is their id.
 */
export function cardOf(person: Newcomer, email: string): TeamPerson {
  const account = mailboxOf(email) === null ? email.slice(0, email.indexOf('@')) : person.id;
  return { name: calledBy(person), account, email };
}
