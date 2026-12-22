// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What the problems read of a project's charter; Vikha keeps none yet, so no plan holds any. */

/** A project's charter: who authorized the project, and how far it is. */
export interface GanttCharter {
  project: string;
  state: 'draft' | 'approved' | 'closing' | 'closed';
}
