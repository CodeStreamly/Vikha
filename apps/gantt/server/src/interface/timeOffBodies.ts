// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Time off as the page sends it (`POST /api/time-off`), validated strictly at the boundary. */
import { TIME_OFF_ACTIONS, TIME_OFF_KINDS, type TimeOffChange } from '@vikha/domain';
import { z } from 'zod';
import type { TimeOffAsked } from '../application/keptTimeOff.ts';
import { changeBy, read, SEEN } from './bodies.ts';

/** The longest id of a person that is taken. */
const MAX_ID = 300;

/** Whose, which days, the hours of part of one, the kind, the note, and the reason of a decline. */
const OFF = z.strictObject({
  person: z.string().min(1).max(MAX_ID),
  from: z.iso.date(),
  to: z.iso.date(),
  hours: z.number().nullable(),
  kind: z.enum(TIME_OFF_KINDS),
  note: z.string(),
  reason: z.string(),
});

/** Time off that begins (no id) or is changed, on the version it was opened at. */
const TIME_OFF_SAVE = z.strictObject({
  id: z.uuid().nullable(),
  seen: SEEN,
  off: OFF,
  change: changeBy(TIME_OFF_ACTIONS),
});

/** Time off and what is done with it, as the page sends them. */
export function timeOffSave(text: string): TimeOffAsked & { readonly change: TimeOffChange } {
  return read(TIME_OFF_SAVE, text);
}
