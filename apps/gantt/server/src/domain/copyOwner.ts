// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The copy's owner: who manages what every workspace of a copy shares, such as its updates.
 *
 * @remarks
 * A copy on its own machine is managed by whoever their rights in the workspace served let. A copy on a server has one
 * owner: the account its environment names, else the owner of its first workspace; its administrator is not the copy's
 * owner, nor is the owner of another workspace.
 */
import type { RoleWord } from './rolesTold.ts';

/** What says whether a person is the copy's owner. */
export interface OwnerFacts {
  /** Whether the copy lives on its own machine: every host name it answers is local. */
  readonly isOnOwnMachine: boolean;
  /** Whether they are whom the copy's environment names as its owner; null when it names nobody. */
  readonly isNamed: boolean | null;
  /** The person's role in the copy's first workspace; null when they have none there, or there is no such workspace. */
  readonly roleInFirst: RoleWord | null;
  /** Whether their rights in the workspace they are served from let them manage what is asked about. */
  readonly isAllowedHere: boolean;
}

/** Whether the person is the copy's owner. */
export function isCopyOwner({ isOnOwnMachine, isNamed, roleInFirst, isAllowedHere }: OwnerFacts): boolean {
  return isOnOwnMachine ? isAllowedHere : (isNamed ?? roleInFirst === 'owner');
}

/** The refusal of anybody else, naming what only the copy's owner does («starts an update»). */
export function copyOwnersOnly(does: string): string {
  return `Only the owner of this copy ${does}`;
}
