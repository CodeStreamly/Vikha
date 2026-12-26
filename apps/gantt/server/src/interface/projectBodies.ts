// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A project made in Vikha itself (`POST /api/projects`) and a change of one (`POST /api/projects/<id>`) as the page
 * sends them, validated strictly at the boundary.
 *
 * @remarks
 * `project.add` carries the project whole: its name, its code (null: none), its start, its deadline (null: none) and
 * the former names, if any.
 * `project.edit` carries what changes: the name, the code (null: none) and the former names, whole, each with the day
 * the page shows for it, which the server keeps by itself; for one made in Vikha its start and deadline too. `project.restore` carries the place in the history (`step`)
 * of the line to go back before.
 */
import type { ProjectChange } from '@vikha/domain';
import { z } from 'zod';
import type { NamingAsked } from '../domain/changingProjects.ts';
import type { ProjectAsked } from '../domain/makingProjects.ts';
import { CHANGE, read, SEEN } from './bodies.ts';

/** A former name as the page sends it. */
const FORMER = z
  .strictObject({ name: z.string(), until: z.string().nullable().exactOptional() })
  .transform(({ name }) => name);

/** A project to make and the change that makes it. */
const ADD = z.object({
  project: z.strictObject({
    name: z.string(),
    code: z.string().nullable(),
    formerNames: z.array(FORMER).default([]),
    start: z.iso.date(),
    deadline: z.iso.date().nullable(),
  }),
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

/** What the making of a project asks for. */
export function projectAdd(text: string): { readonly project: ProjectAsked; readonly change: ProjectChange } {
  return read(ADD, text);
}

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
