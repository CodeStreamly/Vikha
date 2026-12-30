// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The words a member's access is set by hand in: the areas and how far each goes, the projects, and whether they are in. */

/** What a person's rights are set by. */
export type AccessArea = 'tasks' | 'meetings' | 'chart' | 'load' | 'timeOff' | 'money' | 'people' | 'settings' | 'log';

/** How far a person may go in an area. */
export type AccessLevel = 'none' | 'view' | 'edit';

/** Which projects a person sees: every one, or these by id. */
export type ProjectsSeen = 'all' | readonly string[];

/** The rights changed by hand over a role. */
export interface MemberAccess {
  readonly areas?: Readonly<Partial<Record<AccessArea, AccessLevel>>> | undefined;
  readonly projects?: ProjectsSeen | undefined;
}

/** Whether a person is in the workspace: invited and not in yet, in, or left (keeping their history). */
export type MemberState = 'invited' | 'active' | 'left';
