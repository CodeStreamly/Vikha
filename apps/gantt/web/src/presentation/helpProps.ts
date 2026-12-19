// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** «Help and feedback» (#324): how a person reaches Vikha's developers, and the code of the read that failed. */
import type { GanttAppProps } from '../../../design-system/index.d.ts';
import type { Opened } from '../application/loadPlan.ts';
import { FEEDBACK } from '../domain/feedback.ts';

/**
 * GanttApp's help props for one state of the page: the one feedback record, and in the error state the failed read's
 * request code, which its screen shows and a report from it carries; null in every other state.
 *
 * @remarks
 * The record goes as it is: nothing of the workspace is added to it.
 */
export function helpProps(opened: Opened | 'loading'): Pick<GanttAppProps, 'feedback' | 'errorCode'> {
  const errorCode = opened !== 'loading' && opened.state === 'error' ? opened.code : null;
  return { feedback: FEEDBACK, errorCode };
}
