// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * How a Jira site is shaped: which custom fields hold an item's project and start date, and what its status names mean on the chart.
 *
 * @remarks
 * A workspace keeps its own; the usual ones below are what a new workspace starts from.
 */
import type { TaskStatus } from '@vikha/domain';
import type { KeptWay, TrackerFields, TrackerSettings } from '../../domain/workspace.ts';

/** The fields and the status names of one Jira site. */
export interface TrackerShape {
  readonly fields: TrackerFields;
  readonly statuses: Readonly<Record<string, TaskStatus>>;
  /** What a project is there; when nobody said it, the site's tasks tell it (`reading.ts`). */
  readonly way?: KeptWay | undefined;
}

/** The usual shape: «Project» and «Start date» as custom fields, review steps read as «In Review». */
export const USUAL_SHAPE: TrackerShape = {
  fields: { project: 'customfield_10044', start: 'customfield_10015' },
  statuses: {
    'To Do': 'To Do',
    'In Progress': 'In Progress',
    'Ready For QA': 'In Review',
    'In Testing': 'In Review',
    'In Review': 'In Review',
    Blocked: 'Blocked',
    Done: 'Done',
    Canceled: 'Canceled',
    Cancelled: 'Canceled',
  },
};

/** The shape a workspace's tracker settings give, the usual one where they say nothing. */
export function shapeOf(tracker: TrackerSettings): TrackerShape {
  const { fields, statuses, way } = tracker;
  return { fields: fields ?? USUAL_SHAPE.fields, statuses: statuses ?? USUAL_SHAPE.statuses, way };
}
