// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The studio's project kept in Vikha alone: the studio's own website, which no client's tracker knows. */
import type { DemoContent } from '../../application/ports.ts';
import { addDays } from '../../domain/days.ts';
import { mondayFrom } from './calendar.ts';

/** What the studio calls the project it keeps its own work in. */
export const OWN_PROJECT = 'Studio website';

/** How many days before the demo's day the project starts, moved on to a Monday, and how many after that it is due. */
const [BEFORE, LONG] = [28, 88];

/** The projects the studio keeps in Vikha alone on this day: one a few weeks in, due on a Friday two months ahead. */
export function studioOwnProjects(day: string): ReturnType<DemoContent['projects']> {
  const start = mondayFrom(addDays(day, -BEFORE));
  return [{ name: OWN_PROJECT, code: 'SITE', formerNames: [], start, deadline: addDays(start, LONG) }];
}
