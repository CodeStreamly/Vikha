// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The table a role is ticked in: the kinds of data, what is done with each, whose records it reaches, the ready roles
 * and what each comes with.
 *
 * @remarks
 * It is the design system's `GanttRoles`, so the page draws the table the server judges by.
 */
import type { AccessArea } from './access.ts';

/** What is done with a record, in the order of the table's columns; nothing is done unseen. */
export type RoleAct = 'see' | 'create' | 'change' | 'delete' | 'decide';

/** Whose records a row reaches: every one, those of the role's projects, those of the person's own teams, their own. */
export type RoleWhose = 'all' | 'projects' | 'people' | 'own';

/** The reaches, the widest first. */
export const ROLE_REACHES: readonly RoleWhose[] = ['all', 'projects', 'people', 'own'];

/** The kinds of data a role is ticked for. */
export type RoleKind =
  | 'charters'
  | 'plan'
  | 'scope'
  | 'requests'
  | 'acceptance'
  | 'reports'
  | 'tasks'
  | 'meetings'
  | 'risks'
  | 'knowledge'
  | 'agents'
  | 'payments'
  | 'costs'
  | 'contracts'
  | 'team'
  | 'people'
  | 'load'
  | 'timeOff'
  | 'clients'
  | 'log'
  | 'settings'
  | 'roles';

/** A row of the table: whose record the kind is, the area it is part of, the acts and the reaches it offers. */
export interface RoleKindRow {
  readonly id: RoleKind;
  /** Whose record it is: a project's, a person's or the workspace's. */
  readonly of: 'project' | 'person' | 'space';
  readonly area: AccessArea;
  readonly acts: readonly RoleAct[];
  readonly whose: readonly RoleWhose[];
}

const SEE: readonly RoleAct[] = ['see'];
const MAKE: readonly RoleAct[] = ['see', 'create', 'change'];
const FOUR: readonly RoleAct[] = ['see', 'create', 'change', 'delete'];
const EVERY: readonly RoleAct[] = ['see', 'create', 'change', 'delete', 'decide'];
const PLANNED: readonly RoleAct[] = ['see', 'create', 'change', 'decide'];
const ANSWERED: readonly RoleAct[] = ['see', 'change', 'decide'];
const TENDED: readonly RoleAct[] = ['see', 'change'];
const DECIDED: readonly RoleAct[] = ['see', 'decide'];

/** Rows of kinds that are alike in whose record they are, the reaches they offer and the area they are part of. */
function kindsOf(of: RoleKindRow['of'], whose: readonly RoleWhose[]) {
  return (area: AccessArea, ...kinds: readonly (readonly [RoleKind, readonly RoleAct[]])[]): RoleKindRow[] =>
    kinds.map(([id, acts]) => ({ id, of, area, acts, whose }));
}

const ofProject = kindsOf('project', ['all', 'projects']);
const ofPerson = kindsOf('person', ROLE_REACHES);
const ofSpace = kindsOf('space', ['all']);

/** The reaches of what is on projects and somebody's too: a task, a line of the log. */
const OF_SOMEBODY: readonly RoleWhose[] = ['all', 'projects', 'own'];

/**
 * The kinds of data, in the order the table is read.
 *
 * @remarks
 * Of the plan, `create` is a new project, had by who has it on any project; a milestone and a baseline are changes of it.
 */
export const ROLE_KINDS: readonly RoleKindRow[] = [
  ...ofProject('chart', ['charters', PLANNED], ['plan', PLANNED], ['scope', EVERY], ['requests', EVERY]),
  ...ofProject('chart', ['acceptance', ANSWERED], ['reports', MAKE]),
  ...kindsOf('project', OF_SOMEBODY)('tasks', ['tasks', FOUR]),
  ...ofProject('meetings', ['meetings', MAKE]),
  ...ofProject('chart', ['risks', FOUR], ['knowledge', FOUR], ['agents', TENDED]),
  ...ofProject('money', ['payments', EVERY], ['costs', FOUR]),
  ...ofPerson('money', ['contracts', FOUR]),
  ...ofProject('load', ['team', FOUR]),
  ...ofPerson('people', ['people', FOUR]),
  ...ofPerson('load', ['load', SEE]),
  ...ofPerson('timeOff', ['timeOff', EVERY]),
  ...ofProject('people', ['clients', FOUR]),
  ...kindsOf('space', OF_SOMEBODY)('log', ['log', SEE]),
  ...ofSpace('settings', ['settings', TENDED], ['roles', FOUR]),
];

/** The acts of some kinds; a kind that is not named has none. */
export type ActsOfKinds = Readonly<Partial<Record<RoleKind, readonly RoleAct[]>>>;

/** What everybody on the team does with what is about themselves, whatever their roles. */
export const MINE: ActsOfKinds = {
  tasks: FOUR,
  contracts: SEE,
  people: SEE,
  load: SEE,
  timeOff: FOUR,
  log: SEE,
};

/** What can be opened to a client: to see what is sent to them, and to answer where an answer is asked. */
export const FOR_CLIENTS: ActsOfKinds = { charters: DECIDED, requests: DECIDED, acceptance: DECIDED, reports: SEE };

/** The roles every workspace has from the start. */
export type ReadyRole =
  'manager' | 'sponsor' | 'client' | 'product' | 'member' | 'resources' | 'office' | 'observer' | 'finance';

/** The ready roles, in the order they are offered. */
export const ROLES_READY: readonly ReadyRole[] = [
  'manager',
  'sponsor',
  'client',
  'product',
  'member',
  'resources',
  'office',
  'observer',
  'finance',
];

/** These kinds, each only seen. */
function seen(...kinds: readonly RoleKind[]): ActsOfKinds {
  return Object.fromEntries(kinds.map((kind) => [kind, SEE]));
}

/** What each ready role comes with: the acts of the kinds it opens. */
export const COMES: Readonly<Record<ReadyRole, ActsOfKinds>> = {
  manager: {
    ...seen('people', 'load', 'log'),
    ...{ charters: MAKE, plan: PLANNED, scope: EVERY, requests: PLANNED, acceptance: ANSWERED, reports: MAKE },
    ...{ tasks: FOUR, meetings: MAKE, risks: FOUR, knowledge: FOUR, agents: TENDED },
    ...{ payments: MAKE, costs: MAKE, team: FOUR, timeOff: EVERY, clients: FOUR },
  },
  sponsor: {
    ...seen('scope', 'acceptance', 'reports', 'risks', 'knowledge', 'payments', 'costs', 'team', 'clients'),
    ...{ charters: DECIDED, plan: DECIDED, requests: DECIDED },
  },
  client: FOR_CLIENTS,
  product: {
    ...seen('charters', 'plan', 'reports', 'agents', 'team', 'clients'),
    ...{ scope: EVERY, requests: MAKE, acceptance: ANSWERED, tasks: FOUR },
    ...{ meetings: MAKE, risks: MAKE, knowledge: MAKE },
  },
  member: {
    ...seen('charters', 'plan', 'scope', 'requests', 'acceptance', 'reports', 'risks', 'knowledge', 'agents'),
    ...seen('team', 'people', 'load', 'timeOff', 'clients'),
    ...{ tasks: FOUR, meetings: MAKE },
  },
  resources: { ...seen('charters', 'plan', 'load'), team: FOUR, people: FOUR, timeOff: EVERY },
  office: {
    ...seen('charters', 'plan', 'scope', 'requests', 'acceptance', 'tasks', 'meetings', 'agents', 'team', 'clients'),
    ...seen('log', 'settings', 'people', 'load', 'timeOff'),
    ...{ reports: MAKE, risks: MAKE, knowledge: FOUR },
  },
  observer: seen('charters', 'plan', 'scope', 'requests', 'acceptance', 'reports', 'tasks', 'risks', 'team'),
  finance: {
    ...seen('charters', 'plan', 'scope', 'requests', 'acceptance', 'reports', 'tasks', 'risks', 'knowledge'),
    ...seen('agents', 'team', 'people', 'load', 'timeOff', 'clients'),
    ...{ payments: EVERY, costs: FOUR, contracts: FOUR },
  },
};

/** Whose records a ready role reaches in a kind, where it is not the kind's usual reach. */
export const COMES_REACHING: Readonly<Partial<Record<ReadyRole, Readonly<Partial<Record<RoleKind, RoleWhose>>>>>> = {
  resources: { people: 'people', load: 'people', timeOff: 'people' },
  office: { people: 'all', load: 'all', timeOff: 'all' },
  finance: { contracts: 'all' },
};
