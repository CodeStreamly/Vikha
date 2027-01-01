// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the page sends with a change of the workspace's priorities, or of those a project works with, validated strictly
 * at the boundary.
 *
 * @remarks
 * A name or a note that is only too long for the rules is let through to them, so the page is answered with the field;
 * what is refused here is what no form of the page sends.
 */
import { PRIORITY_COLORS, type PriorityGiving } from '@vikha/domain';
import { z } from 'zod';
import { ID, isEachOnce, isOfShown, MAX_ID, NOT_SHOWN, SHOWN } from './answerBodies.ts';
import { CHANGE } from './bodies.ts';

/** The longest words a body may carry; a reason as long is what the workspace's history keeps. */
const MAX_WORDS = 2000;

/** The most priorities a body may carry. */
export const MAX_PRIORITIES = 200;

/** Words typed, an accented letter spelt one way; null for none. */
export const WORDS = z.string().normalize('NFC').max(MAX_WORDS).nullable();

/** Ids that name each priority once. */
const IDS = z.array(ID).max(MAX_PRIORITIES).refine(isEachOnce, 'each priority once');

/** What a priority says. */
const SAID = { name: WORDS, color: z.enum(PRIORITY_COLORS), note: WORDS };

/** What a priority is to be; `first` when a new task gets it from now on. */
const DRAFT = z.strictObject({ ...SAID, first: z.literal(true).exactOptional() });

/** A priority as the page read it. */
const WAS = z.strictObject({ id: ID, ...SAID });

/** How many tasks the person was told. */
const COUNT = z.int().nonnegative();

/** One change of the workspace's priorities. */
export const PRIORITY_ASKED = [
  z.strictObject({ action: z.literal('priority.add'), entry: DRAFT }),
  z.strictObject({ action: z.literal('priority.edit'), was: WAS, entry: DRAFT }),
  z.strictObject({ action: z.literal('priority.move'), order: IDS, seen: IDS }),
  z
    .strictObject({ action: z.literal('priority.remove'), was: WAS, to: ID.nullable(), n: COUNT, ...SHOWN })
    .refine(isOfShown, NOT_SHOWN),
] as const;

/** Which priorities a project works with; null for all of them, a choice of none being the rules' to refuse. */
const CHOICE = z
  .strictObject({
    ids: IDS,
    first: z.string().max(MAX_ID),
    notes: z.record(ID, z.string().normalize('NFC').max(MAX_WORDS)),
  })
  .refine(({ ids, first }) => ids.length === 0 || ids.includes(first), 'a new task gets one of them')
  .nullable();

/** Where the tasks of the priorities left out go, those of each shown apart. */
const MOVES = z
  .array(z.strictObject({ from: ID, to: ID, n: COUNT, ...SHOWN }).refine(isOfShown, NOT_SHOWN))
  .max(MAX_PRIORITIES)
  .refine((moves) => isEachOnce(moves.map(({ from }) => from)), 'each priority once')
  .refine((moves) => isEachOnce(moves.flatMap(({ seen = [] }) => seen)), 'each task in one move');

/** A project given its priorities (`POST /api/projects/<id>`). */
export const GIVE = z
  .strictObject({
    project: z.strictObject({ priorities: CHOICE }),
    seen: CHOICE,
    moves: MOVES,
    change: z.object({ action: z.literal('priority.give'), ...CHANGE, comment: z.string().max(MAX_WORDS) }),
  })
  .refine(
    ({ project: { priorities }, moves }) =>
      moves.every(({ to }) => priorities === null || priorities.ids.length === 0 || priorities.ids.includes(to)),
    'the tasks go to one it works with',
  );

/** A project given its priorities, as it was read. */
export type PriorityGive = z.infer<typeof GIVE>;

/** What a project is given, as the rules read it. */
export function givingOf({ project, seen, moves, change }: PriorityGive): PriorityGiving {
  return { action: change.action, seen, priorities: project.priorities, moves };
}
