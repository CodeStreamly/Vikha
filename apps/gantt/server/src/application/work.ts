// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Changing the statuses and types of the workspace's tasks, one change at a time. */
import type { Access, WorkAsked, WorkLists } from '@vikha/domain';
import { workChanged } from '../domain/changingWork.ts';
import { isProjectReached, OutOfReachError } from '../domain/seen.ts';
import type { WorkReason, WorkStore } from './ports.ts';

/** Who makes the change, by their email, and why, with the projects they see. */
interface WorkChanger extends WorkReason {
  readonly projects: Access['projects'];
}

/**
 * Add, change or remove one status or type; the lists after it.
 *
 * @security the workspace's statuses and types - every project's tasks stand in them, so they are changed only by a
 *   person who sees every project
 *
 * @throws OutOfReachError for one who does not; WorkRefusedError, ConflictError or RefusedError, nothing kept.
 */
export async function changeWork(store: WorkStore, asked: WorkAsked, changer: WorkChanger): Promise<WorkLists> {
  const { projects, by, ...why } = changer;
  if (!isProjectReached(projects, null)) throw new OutOfReachError("changes the workspace's settings");
  return store.change((held, id) => workChanged(held, asked, id), { ...why, by: by.toLowerCase() });
}
