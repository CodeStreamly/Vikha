// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A project made (`POST /api/projects`) and a change of one (`POST /api/projects/<id>`) as the page
 * sends them, validated strictly at the boundary.
 *
 * @remarks
 * `project.add` carries the project whole: its name, its code (null: none), its start, its deadline (null: none) and
 * the former names, if any; one made of the tracker's carries `tracker`, its key there, in place of the days.
 * `project.edit` carries what changes: the name, the code (null: none) and the former names, whole, each with the day
 * the page shows for it, which the server keeps by itself; for one made in Vikha its start and deadline too. `project.restore` carries the place in the history (`step`)
 * of the line to go back before. `priority.give` carries which of the workspace's priorities the project works with
 * (`priorityBodies.ts`).
 */
import type { PriorityGiving, ProjectChange } from '@vikha/domain';
import { z } from 'zod';
import type { NamingAsked } from '../domain/changingProjects.ts';
import type { ProjectAsked } from '../domain/makingProjects.ts';
import type { KeyPicked } from '../application/trackerProjects.ts';
import { CHANGE, read, SEEN } from './bodies.ts';
import { GIVE, givingOf, type PriorityGive } from './priorityBodies.ts';
import { PROJECT_KEY } from './workspaceBodies.ts';

/** A former name as the page sends it. */
const FORMER = z
  .strictObject({ name: z.string(), until: z.string().nullable().exactOptional() })
  .transform(({ name }) => name);

/** What a project to make is called. */
const CALLED = { name: z.string(), code: z.string().nullable(), formerNames: z.array(FORMER).default([]) };

/** A project to make in Vikha. */
const OWN = z.strictObject({ ...CALLED, start: z.iso.date(), deadline: z.iso.date().nullable() });

/** A project to make of the tracker's one with this key. */
const PICKED = z
  .strictObject({ ...CALLED, tracker: z.strictObject({ key: PROJECT_KEY }) })
  .transform(({ tracker, ...called }): KeyPicked => ({ ...called, key: tracker.key }));

/** A project to make and the change that makes it. */
const ADD = z.object({
  project: z.union([OWN, PICKED]),
  change: z.object({ action: z.literal('project.add'), ...CHANGE }),
});

/** What is changed and the change. */
const EDIT = z.object({
  project: z.strictObject({
    name: z.string().exactOptional(),
    code: z.string().nullable().exactOptional(),
    formerNames: z.array(FORMER).exactOptional(),
    start: z.iso.date().exactOptional(),
    deadline: z.iso.date().nullable().exactOptional(),
  }),
  seen: SEEN,
  change: z.object({ action: z.literal('project.edit'), ...CHANGE }),
});

/** The line of the history to go back before and the change. */
const RESTORE = z.object({
  step: SEEN,
  seen: SEEN,
  change: z.object({ action: z.literal('project.restore'), ...CHANGE }),
});

/** The making of a project, in Vikha or of the tracker's. */
interface ProjectAdding {
  readonly project: ProjectAsked | KeyPicked;
  readonly change: ProjectChange;
}

/** What the making of a project asks for. */
export function projectAdd(text: string): ProjectAdding {
  return read(ADD, text);
}

/** What a project's save asks for, on the version it was opened at. */
interface ProjectSave {
  readonly seen: number;
  readonly asked: NamingAsked;
  readonly change: ProjectChange;
}

/** The priorities a project is given, and why. */
export interface PrioritiesSave {
  readonly given: PriorityGiving;
  readonly change: PriorityGive['change'];
}

/** What a project's save asks for, by the action its change names. */
export function projectSave(text: string): ProjectSave | PrioritiesSave {
  const sent = read(z.union([EDIT, RESTORE, GIVE]), text);
  if ('moves' in sent) return { given: givingOf(sent), change: sent.change };
  const { seen, change } = sent;
  return { seen, change, asked: 'step' in sent ? { step: sent.step } : sent.project };
}
