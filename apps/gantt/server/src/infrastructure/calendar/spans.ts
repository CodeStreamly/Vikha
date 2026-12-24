// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The days a calendar event covers, in the team's time zone, and its hours when it is part of one day.
 */
import { addDays } from '../../domain/days.ts';
import type { TimeOff } from '../../domain/timeOff.ts';
import { dayIn } from '../zone.ts';

/** Milliseconds in an hour. */
const HOUR_MS = 3_600_000;

/** What an event is about, who made it, and which time off Vikha wrote it for, if it did. */
type About = Pick<TimeOff, 'id' | 'summary' | 'creator' | 'wrote'>;

/** When a timed event starts and ends. */
interface Span {
  readonly start: Date;
  readonly end: Date;
}

/**
 * A timed event as the local days it touches.
 *
 * @remarks
 * Inside one day it counts its hours; over midnight it covers each day whole. It ends just before its end time.
 */
export function timedOff(about: About, span: Span, zone: string): TimeOff {
  const { start, end } = span;
  const first = dayIn(start, zone);
  const last = end > start ? dayIn(new Date(end.getTime() - 1000), zone) : first;
  const hours = first === last ? (end.getTime() - start.getTime()) / HOUR_MS : null;
  return { ...about, first, last, hours };
}

/** An all-day event as its days: its end day is the day after its last. */
export function allDayOff(about: About, start: string, end: string): TimeOff {
  return { ...about, first: start, last: end > start ? addDays(end, -1) : start, hours: null };
}
