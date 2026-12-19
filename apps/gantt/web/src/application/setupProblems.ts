// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Where problems go, between the workspace's settings window and the server: the window's choice with both address
 * fields, the server's with only the chosen address.
 *
 * @remarks
 * The window keeps what was typed in a field while another choice is picked; the server keeps only the chosen
 * address, so a field left filled is neither sent nor a part Vikha does not keep.
 *
 * @knownIssue access - only people who may view the settings get the owner's choice; everyone else's «Report a
 * problem» goes to GitHub, since GanttApp reads it from the workspace's setup alone (#338)
 */
import type { WorkspaceProblems } from '@vikha/domain';
import type { WorkspaceSetup } from '../../../design-system/index.d.ts';

/** Where problems go as the window shows it: the choice, its address in its field, the other field empty. */
export function problemsShown(problems: WorkspaceProblems): NonNullable<WorkspaceSetup['problems']> {
  return {
    to: problems.to,
    link: problems.to === 'link' ? problems.link : '',
    email: problems.to === 'email' ? problems.email : '',
  };
}

/** Where problems go as the server keeps it: the window's choice with only its own address; none chosen, GitHub. */
export function problemsAsked(set: WorkspaceSetup['problems']): WorkspaceProblems {
  if (set === undefined) return { to: 'github' };
  switch (set.to) {
    case 'link':
      return { to: 'link', link: set.link ?? '' };
    case 'email':
      return { to: 'email', email: set.email ?? '' };
    case 'off':
      return { to: 'off' };
    case 'github':
      return { to: 'github' };
  }
}
