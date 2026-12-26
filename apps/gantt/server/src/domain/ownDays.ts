// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The days of a project made in Vikha itself: when it starts, which is always said, and when it is due, if it is.
 *
 * @remarks
 * A project of the task source has none here: its days are its tasks'.
 */
import type { ProjectDays } from '@vikha/domain';
import type { KnownProject } from './projects.ts';
import { FieldRefusedError } from './recording.ts';

/**
 * The days an own project may have.
 *
 * @throws FieldRefusedError when it is due before it starts.
 */
export function daysChecked(days: Readonly<ProjectDays>): ProjectDays {
  const { start, deadline } = days;
  if ((deadline ?? start) < start) {
    throw new FieldRefusedError('deadline', 'the deadline cannot be before the start');
  }
  return { start, deadline };
}

/**
 * The days the project is to have, each as asked, else as it is; none for a project of the task source.
 *
 * @throws FieldRefusedError when a project of the task source is given one, or an own one is due before it starts.
 */
export function daysAsked({ own }: KnownProject, asked: Readonly<Partial<ProjectDays>>): Partial<ProjectDays> {
  if (own !== undefined) return daysChecked({ ...own, ...asked });
  const [field] = (['start', 'deadline'] as const).filter((one) => asked[one] !== undefined);
  if (field !== undefined) throw new FieldRefusedError(field, 'only a project made in Vikha has days of its own');
  return {};
}
