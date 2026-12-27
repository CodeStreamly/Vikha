// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** «Help and feedback» (#324): how a person reaches Vikha's developers, and the code of the read that failed. */
import type { WorkspaceProblems } from '@vikha/domain';
import type { GanttAppProps } from '../../../design-system/index.d.ts';
import type { Opened } from '../application/loadPlan.ts';
import { FEEDBACK } from '../domain/feedback.ts';

/** What help needs of the page: where problems go, as it stands at each draw (application/problems.ts). */
export interface HelpDeps {
  readonly problems: () => WorkspaceProblems;
}

/**
 * GanttApp's help props for one state of the page: the feedback record with where problems go, and in the error state
 * the failed read's request code, which its screen shows and a report from it carries, and its kind, which the screen
 * says in place of the connection to check (`database-away`); null in every other state.
 *
 * @remarks
 * Nothing else of the workspace is added to the record.
 */
export function helpProps(
  opened: Opened | 'loading',
  { problems }: HelpDeps,
): Pick<GanttAppProps, 'feedback' | 'errorCode' | 'errorKind'> {
  const { code, kind = null } = opened !== 'loading' && opened.state === 'error' ? opened : { code: null };
  return { feedback: { ...FEEDBACK, problems: problems() }, errorCode: code, errorKind: kind };
}
