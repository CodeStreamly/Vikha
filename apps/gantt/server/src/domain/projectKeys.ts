// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The key of a project kept in Vikha, its code: what the keys of its tasks start with, `HS` for «Harbor site».
 *
 * @remarks
 * A project may still have a code from before that is no key: its tasks go on by the workspace's own start until a key
 * is chosen. A project of a tracker keeps a code of any shape, since the tracker names its tasks.
 */
import type { KnownProject } from './projects.ts';
import { prefixOf } from './taskPrefix.ts';

/** A key: two to ten Latin capitals and digits, a letter first. */
const KEY = /^[A-Z][A-Z0-9]{1,9}$/u;

/** Whether the code can start the keys of tasks. */
export function isKey(code: string): boolean {
  return KEY.test(code);
}

/** The key the project numbers its tasks by; null for one of a tracker, and for one with no code or no key for it. */
export function projectKey({ own, code }: Pick<KnownProject, 'own' | 'code'>): string | null {
  return own !== undefined && code !== undefined && isKey(code) ? code : null;
}

/** What the key of some task starts with, and the project that task is of; null when no project is known for it. */
export interface StartHeld {
  readonly start: string;
  readonly project: string | null;
}

/** A task by every key it has or had, and its project. */
export interface TaskKeys {
  readonly key: string;
  readonly formerKeys?: readonly string[];
  readonly project: string | null;
}

/** What the keys of these tasks start with, those they had before too, each start of a project once. */
export function startsHeld(tasks: readonly TaskKeys[]): StartHeld[] {
  const held = tasks.flatMap(({ key, formerKeys = [], project }) =>
    [key, ...formerKeys].map((one) => ({ start: prefixOf(one), project })),
  );
  return [...new Map(held.map((one) => [JSON.stringify([one.start, one.project]), one])).values()];
}

/** The starts no project may newly take of a tracker's: of its tasks, each with its project, and of its projects chosen. */
export function startsBeside(tracker: ReadonlySet<string>, tasks: readonly TaskKeys[]): StartHeld[] {
  return [...startsHeld(tasks), ...[...tracker].map((start) => ({ start, project: null }))];
}
