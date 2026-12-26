// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The owner of a workspace a person made, put on its team when they come in and are off it (`domain/ownersPlace.ts`).
 */
import type { Newcomer } from '../domain/newcomers.ts';
import { isOwnerOff, ownerPlaced } from '../domain/ownersPlace.ts';
import type { CopyWorkspace } from './workspace.ts';

/** This person came into the workspace held: its owner, off the team where they are to be on it, is put there, logged. */
export async function placeOwner(copy: Pick<CopyWorkspace, 'held' | 'edit'>, person: Newcomer): Promise<void> {
  const held = copy.held();
  if (held === null || !isOwnerOff(held, person)) return;
  const entry = { by: person.email, comment: '', summary: `The owner, ${person.name}, is on the team` };
  await copy.edit(ownerPlaced(person), entry);
}
