// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A change of what a project is called as the page sends it (`POST /api/projects/<id>`), validated strictly at the
 * boundary.
 *
 * @remarks
 * `project.edit` carries what changes: the name, the code (null: none) and the former names, whole, each with the day
 * the page shows for it, which the server keeps by itself. `project.restore` carries the place in the history (`step`)
 * of the line to go back before.
 */
import type { ProjectChange } from '@vikha/domain';
import { z } from 'zod';
import type { NamingAsked } from '../domain/changingProjects.ts';
import { CHANGE, read, SEEN } from './bodies.ts';

/** A former name as the page sends it. */
const FORMER = z
  .strictObject({ name: z.string(), until: z.string().nullable().exactOptional() })
  .transform(({ name }) => name);

/** What is changed and the change. */
const EDIT = z.object({
  project: z.strictObject({
    name: z.string().exactOptional(),
    code: z.string().nullable().exactOptional(),
    formerNames: z.array(FORMER).exactOptional(),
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

/** What a project's save asks for, on the version it was opened at. */
interface ProjectSave {
  readonly seen: number;
  readonly asked: NamingAsked;
  readonly change: ProjectChange;
}

/** What a project's save asks for, by the action its change names. */
export function projectSave(text: string): ProjectSave {
  const sent = read(z.union([EDIT, RESTORE]), text);
  const { seen, change } = sent;
  return { seen, change, asked: 'step' in sent ? { step: sent.step } : sent.project };
}
