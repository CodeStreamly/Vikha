// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The body a member's access is saved by, checked. */
import { AREAS_BY_HAND, type WorkspaceMember } from '@vikha/domain';
import { z } from 'zod';
import { read } from './bodies.ts';
import { ROLE_ID, ROLE_ROWS } from './roleBodies.ts';

/** The projects something is given on. */
const PROJECTS = z.union([z.literal('all'), z.array(z.string().min(1).max(200)).max(500)]);

/** What was set by hand over a role, and the exceptions the member is kept with, sent as they were read. */
export const ACCESS_GIVEN = z
  .object({
    areas: z.partialRecord(z.enum(AREAS_BY_HAND), z.enum(['none', 'view', 'edit'])).optional(),
    projects: PROJECTS.optional(),
    except: z
      .array(z.strictObject({ projects: PROJECTS, can: ROLE_ROWS }))
      .max(500)
      .optional(),
  })
  .strict();

/** A person's access as the page sends it: their role, the areas and projects changed by hand, their state. */
const MEMBER_SAVE = z
  .object({
    member: z
      .object({
        email: z.email().max(320),
        person: z.string().min(1).max(200).nullable(),
        role: ROLE_ID,
        access: ACCESS_GIVEN,
        state: z.enum(['invited', 'active', 'left']),
      })
      .strict(),
    note: z.string().max(2000).default(''),
  })
  .strict();

/** The member's access as set, and why. */
export function memberSave(text: string): readonly [WorkspaceMember, string] {
  const sent = read(MEMBER_SAVE, text);
  return [sent.member, sent.note];
}
