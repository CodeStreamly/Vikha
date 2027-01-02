// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Who saves and who reads in a test of a use case alone: with rights that nobody takes from them meanwhile. */
import { BY_ITSELF, type ReadingAsker, type Saver, type SavingAsker } from '../src/application/author.ts';
import type { TaskAsker } from '../src/application/ownTasks.ts';
import type { Rights } from '../src/domain/rights.ts';
import { makeViewer } from './planning.ts';
import { ROLE_TEMPLATES } from './setAreas.ts';

/** One who saves with these rights. */
export function saverOf(rights: Rights): Saver {
  return { ...BY_ITSELF, rights };
}

/** One known by this email (null: the copy's owner) who reads and saves with these rights, before a wait and after it. */
export function askerWith(rights: Rights, email: string | null = null): ReadingAsker & SavingAsker {
  const asker = { ...saverOf(rights), email };
  return { ...asker, again: () => Promise.resolve(asker) };
}

/** A manager who sees every project, whom the plan names so: who saves tasks and reads them. */
export function taskAskerBy(by: string): TaskAsker {
  const viewer = makeViewer(ROLE_TEMPLATES.manager);
  return { viewer, by, heldStill: BY_ITSELF.heldStill, again: () => Promise.resolve(viewer) };
}
