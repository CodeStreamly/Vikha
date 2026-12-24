// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What the page sends with a decision about the problems, validated strictly at the boundary. */
import { ITEM_MARKS, PROBLEM_RULES, type CheckChange, type DismissalChange, type MarkChange } from '@vikha/domain';
import { z } from 'zod';
import type { MarkAsked } from '../application/decisions.ts';
import { changeBy, read } from './bodies.ts';

/** The longest id of a problem, a project or a task that is taken, and the longest text of a problem's facts. */
const [MAX_ID, MAX_FACTS] = [300, 2000];

/** A check: its rule, for a project or (null) the whole workspace. */
const CHECK = z.object({
  rule: z.enum(PROBLEM_RULES),
  project: z.string().min(1).max(MAX_ID).nullable(),
});

/** A problem, with the facts the page read it by. */
const PROBLEM = z.object({ id: z.string().min(1).max(MAX_ID), facts: z.string().max(MAX_FACTS).exactOptional() });

/** A mark on a task, set or taken off. */
const MARK = z.object({ key: z.string().min(1).max(MAX_ID), mark: z.enum(ITEM_MARKS), on: z.boolean() });

/** A decision about a check (`POST /api/problems/checks`). */
const CHECK_SAVE = z.object({ check: CHECK, change: changeBy(['check.off', 'check.on', 'check.keep']) });

/** A decision about a problem (`POST /api/problems`). */
const PROBLEM_SAVE = z.object({ problem: PROBLEM, change: changeBy(['problem.dismiss', 'problem.return']) });

/** A mark on a task (`POST /api/problems/marks`). */
const MARK_SAVE = z.object({ mark: MARK, change: changeBy(['item.mark']) });

/** A decision about a check, as the page sends it. */
export function checkSave(text: string): { readonly check: z.infer<typeof CHECK>; readonly change: CheckChange } {
  return read(CHECK_SAVE, text);
}

/** A decision about a problem, as the page sends it. */
export function problemSave(text: string): {
  readonly problem: z.infer<typeof PROBLEM>;
  readonly change: DismissalChange;
} {
  return read(PROBLEM_SAVE, text);
}

/** A mark on a task, as the page sends it. */
export function markSave(text: string): { readonly mark: MarkAsked; readonly change: MarkChange } {
  return read(MARK_SAVE, text);
}
