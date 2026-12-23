// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The projects as a task source names them: by an id of its own that stays through a rename, and by their names there.
 */
import { isSameName } from './projectNames.ts';
import type { SourcedTask } from './tasks.ts';
import { filled } from './values.ts';

/** A project as its source names it: the source's id for it, and the name it had there when last read. */
export interface ProjectSource {
  readonly id: string;
  readonly name: string;
}

/** A project the tasks name: its source as it is now, and the other names tasks were read with. */
export interface SeenProject extends ProjectSource {
  readonly earlier: readonly string[];
}

/** The projects the tasks name with their source's id, each once, in the tasks' order. */
export function projectsSeen(tasks: readonly SourcedTask[]): SeenProject[] {
  const seen = new Map<string, SeenProject>();
  for (const { project, origin } of tasks) {
    const name = filled(project);
    if (origin === undefined || name === null) continue;
    const { earlier } = seen.get(origin.id) ?? { earlier: [] };
    const isKnown = [name, ...earlier].some((one) => isSameName(one, origin.readAs));
    seen.set(origin.id, { id: origin.id, name, earlier: isKnown ? earlier : [...earlier, origin.readAs] });
  }
  return [...seen.values()];
}
