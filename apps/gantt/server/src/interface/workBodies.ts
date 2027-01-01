// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the page sends with a change of the tasks' statuses, types and priorities, validated strictly at the boundary.
 */
import { WORK_LEVELS, WORK_MEANINGS, type PriorityAsked, type WorkAsked } from '@vikha/domain';
import { z } from 'zod';
import { ID, isOfShown, NOT_SHOWN, SHOWN, SHOWN_OF_TYPE } from './answerBodies.ts';
import { read } from './bodies.ts';
import { PRIORITY_ASKED } from './priorityBodies.ts';

/** The most statuses a type names. */
export const MAX_STATUSES = 200;

/** The longest name of a status or a type, and the longest reason. */
const [MAX_NAME, MAX_COMMENT] = [40, 2000];

/** What it is to be called, without the spaces around, an accented letter spelt one way. */
export const CALLED = z.string().trim().normalize('NFC').max(MAX_NAME);

/** What it is to be called; null for the page's name. */
const NAME = CALLED.nullable();

/** The statuses a type goes through, each once; null for every one. */
const STATUSES = z
  .array(ID)
  .max(MAX_STATUSES)
  .transform((ids) => [...new Set(ids)])
  .nullable();

/** What a status is to be. */
const STATUS = z.strictObject({ name: NAME, means: z.enum(WORK_MEANINGS) });

/** What a type is to be; its level is given once, as it is added. */
const TYPE = z.strictObject({ name: NAME, statuses: STATUSES });

/** A type added. */
const NEW_TYPE = TYPE.extend({ level: z.enum(WORK_LEVELS) });

/** A status as the page read it. */
const WAS_STATUS = STATUS.extend({ id: ID });

/** A type as the page read it. */
const WAS_TYPE = NEW_TYPE.extend({ id: ID });

/** The two lists, as a change names them. */
const [STATUSES_LIST, TYPES_LIST] = [z.literal('statuses'), z.literal('types')];

/** Where the tasks of what is removed go; null when it has none. */
const TO = ID.nullable();

/** One change: a status, a type or a priority added, changed or removed, or the priorities put in another order. */
const ASKED = z.union([
  z.strictObject({ action: z.literal('work.add'), list: STATUSES_LIST, entry: STATUS }),
  z.strictObject({ action: z.literal('work.add'), list: TYPES_LIST, entry: NEW_TYPE }),
  z.strictObject({ action: z.literal('work.edit'), list: STATUSES_LIST, was: WAS_STATUS, entry: STATUS }),
  z.strictObject({ action: z.literal('work.edit'), list: TYPES_LIST, was: WAS_TYPE, entry: TYPE }),
  z
    .strictObject({ action: z.literal('work.remove'), list: STATUSES_LIST, was: WAS_STATUS, to: TO, ...SHOWN })
    .refine(isOfShown, NOT_SHOWN),
  z
    .strictObject({ action: z.literal('work.remove'), list: TYPES_LIST, was: WAS_TYPE, to: TO, ...SHOWN_OF_TYPE })
    .refine(isOfShown, NOT_SHOWN),
  ...PRIORITY_ASKED,
]);

/** The change and why (`POST /api/workspace/work`). */
const WORK_SAVE = z.strictObject({ change: ASKED, comment: z.string().max(MAX_COMMENT) });

/** The change of the lists, and why, as the page sends it. */
export function workSave(text: string): { readonly change: WorkAsked | PriorityAsked; readonly comment: string } {
  return read(WORK_SAVE, text);
}
