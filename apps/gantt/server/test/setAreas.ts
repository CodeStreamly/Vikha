// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Rights drawn by whole areas, as a member's record sets them by hand, for the tests that ask what each opens. */
import type { AccessArea, AccessLevel, ProjectsSeen } from '@vikha/domain';

/** A role a test gives by name. */
export type AccessRole = 'owner' | 'manager' | 'member' | 'finance' | 'client';

/** The areas. */
export const ACCESS_AREAS: readonly AccessArea[] = [
  'tasks',
  'meetings',
  'chart',
  'load',
  'timeOff',
  'money',
  'people',
  'settings',
  'log',
];

/** A person's rights in full: a level for every area, and the projects they see. */
export interface Access {
  readonly areas: Readonly<Record<AccessArea, AccessLevel>>;
  readonly projects: ProjectsSeen;
}

/** A level for every area. */
function every(level: AccessLevel): Record<AccessArea, AccessLevel> {
  return {
    tasks: level,
    meetings: level,
    chart: level,
    load: level,
    timeOff: level,
    money: level,
    people: level,
    settings: level,
    log: level,
  };
}

/** The areas a test sets by hand to draw each role. */
export const ROLE_TEMPLATES: Readonly<Record<AccessRole, Access>> = {
  owner: { areas: { ...every('edit'), log: 'view' }, projects: 'all' },
  manager: { areas: { ...every('edit'), settings: 'view', log: 'view' }, projects: 'all' },
  member: {
    areas: {
      ...every('none'),
      tasks: 'edit',
      meetings: 'edit',
      chart: 'view',
      load: 'view',
      timeOff: 'view',
      people: 'view',
    },
    projects: 'all',
  },
  finance: {
    areas: {
      ...every('none'),
      tasks: 'view',
      chart: 'view',
      load: 'view',
      timeOff: 'view',
      money: 'edit',
      people: 'view',
    },
    projects: 'all',
  },
  client: { areas: { ...every('none'), tasks: 'view', chart: 'view' }, projects: [] },
};
