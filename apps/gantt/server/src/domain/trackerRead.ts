// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What a workspace reads its tracker for, by which a pull is told from one made for what it read before. */
import { projectsText, type TrackerProjects } from '@vikha/domain';

/** The tracker's site and the projects of it a workspace reads, as its settings have them. */
export interface TrackerRead {
  readonly site: string;
  readonly projects: TrackerProjects;
}

/** Whether both read the same projects of the same site, in whatever order they were chosen. */
export function isSameRead(one: TrackerRead, other: TrackerRead): boolean {
  return one.site === other.site && projectsText(one.projects) === projectsText(other.projects);
}
