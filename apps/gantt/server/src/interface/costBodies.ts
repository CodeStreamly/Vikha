// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A save of a cost as the page sends it (`POST /api/costs`), validated strictly at the boundary, and what is said of
 * one that is not taken.
 */
import { COST_CATEGORIES, COST_KINDS, type CostChange, type GanttCost } from '@vikha/domain';
import { z } from 'zod';
import { NOT_TAKEN } from '../domain/costs.ts';
import { changeBy, read, SOURCE } from './bodies.ts';

/** A change to a cost. */
const COST_CHANGE = changeBy(['cost.add', 'cost.edit', 'cost.delete', 'cost.restore']);

/** A cost as its window sends it. */
export const COST: z.ZodType<GanttCost> = z.object({
  id: z.string().nullable(),
  kind: z.enum(COST_KINDS),
  category: z.enum(COST_CATEGORIES).exactOptional(),
  title: z.string(),
  vendor: z.string(),
  project: z.string().nullable(),
  payments: z.array(z.string()).exactOptional(),
  rate: z.number().nullable().exactOptional(),
  rateSource: SOURCE.exactOptional(),
  amount: z.number(),
  currency: z.string(),
  billing: z.enum(['month', 'year', 'once']),
  from: z.string(),
  to: z.string().nullable(),
  seats: z.number().int().nullable(),
  owner: z.string().nullable(),
  note: z.string(),
  log: z.array(
    COST_CHANGE.extend({ at: z.string(), agent: z.string().exactOptional(), closed: z.literal(true).exactOptional() }),
  ),
});

/** A cost's save: the cost and the change. */
const COST_SAVE = z.object({ cost: COST, change: COST_CHANGE });

/** What is said of a field of the cost, by its place in the save. */
const WORDS: ReadonlyMap<string, string> = new Map(
  Object.entries(NOT_TAKEN).map(([field, words]) => [`cost.${field}`, words]),
);

/** A save of a cost that is not one, told in the words of its window. */
export class UnreadableCostError extends Error {
  /** The error's name, as reports show it. */
  override readonly name = 'UnreadableCostError';

  /** The refusal of this body, by the first field with words of its own that is wrong in it. */
  constructor(cause: unknown) {
    const issues = cause instanceof z.ZodError ? cause.issues : [];
    const said = issues.flatMap(({ path }) => WORDS.get(path.join('.')) ?? []);
    super(said[0] ?? 'Vikha could not read this cost: reload the page and record it again', { cause });
  }
}

/**
 * The cost and the change of a cost's save.
 *
 * @throws UnreadableCostError when the body is not one.
 */
export function costSave(text: string): readonly [GanttCost, CostChange] {
  try {
    const { cost, change } = read(COST_SAVE, text);
    return [cost, change];
  } catch (error: unknown) {
    throw new UnreadableCostError(error);
  }
}
