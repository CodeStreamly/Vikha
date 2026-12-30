// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The projects as a task source names them: by an id of its own that stays through a rename, and by their names there.
 */
import { isSameName } from './projectNames.ts';
import type { SourcedTask } from './tasks.ts';
import { filled } from './values.ts';

/** A project as its source names it: the source's id for it, and the name and the key it had there when last read. */
export interface ProjectSource {
  readonly id: string;
  readonly name: string;
  /** What the keys of its tasks start with; absent where the source's project is no project of the tracker itself. */
  readonly key?: string;
}

/** A project the tasks name: its source as it is now, and the other names tasks were read with. */
export interface SeenProject extends ProjectSource {
  readonly earlier: readonly string[];
}

/** The project's source as it is now, none of what it was read with before. */
export function sourceOf({ id, name, key }: ProjectSource): ProjectSource {
  return { id, name, ...(key === undefined ? {} : { key }) };
}

/** The source after it was read again: the very same when nothing of it changed, or it was not read. */
export function sourceNow(held: ProjectSource, seen: ProjectSource | undefined): ProjectSource {
  const now = { ...held, ...(seen && sourceOf(seen)) };
  return now.name === held.name && now.key === held.key ? held : now;
}

/** The projects the tasks name with their source's id, each once, in the tasks' order. */
export function projectsSeen(tasks: readonly SourcedTask[]): SeenProject[] {
  const seen = new Map<string, SeenProject>();
  for (const { project, origin } of tasks) {
    const name = filled(project);
    if (origin === undefined || name === null) continue;
    const { earlier } = seen.get(origin.id) ?? { earlier: [] };
    const isKnown = [name, ...earlier].some((one) => isSameName(one, origin.readAs));
    const source = sourceOf({ ...origin, name });
    seen.set(origin.id, { ...source, earlier: isKnown ? earlier : [...earlier, origin.readAs] });
  }
  return [...seen.values()];
}
