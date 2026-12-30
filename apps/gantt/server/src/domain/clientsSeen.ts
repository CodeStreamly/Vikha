// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Which of a workspace's connected AI clients a person is shown, and so may change or end: each person has their own
 * clients, and who manages the workspace has them all.
 */
import type { Connection } from './access.ts';
import type { Rights } from './rights.ts';

/** Who asks: their rights, and the address they are signed in with (null: nobody is, and the rights are the owner's). */
interface Asking {
  readonly rights: Rights;
  readonly email: string | null;
}

/** Whether the person signed in with this address let the client in; nobody did on a copy without sign-in. */
export function isLetInBy({ person }: Pick<Connection, 'person'>, email: string | null): boolean {
  return person !== null && person.email === email?.toLowerCase();
}

/**
 * The clients shown to the one who asks.
 *
 * @security one who may not change the workspace's settings - the clients they let in themselves, and that no other is there
 */
export function clientsSeen(clients: readonly Connection[], { rights, email }: Asking): readonly Connection[] {
  return rights.may('settings', 'change') ? clients : clients.filter((client) => isLetInBy(client, email));
}
