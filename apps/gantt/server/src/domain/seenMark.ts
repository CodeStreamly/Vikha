// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A person's mark: a digest of their rights, then one of everything their page shows, so it changes only when
 * something they may see did.
 *
 * @remarks
 * What is digested is narrowed as each route narrows its answer: the plan to what the person may see (`seen.ts`),
 * with the words they are told of its problems (`seenDecisions.ts`), the
 * workspace's settings to who sees them, the members to those they are told of (`seatsSeen.ts`); the connected AI clients are given as the
 * person is shown them and the agent key for the workspace's owner alone (`application/changes.ts`); the shared
 * settings are everyone's but for the entries of what they do not see (`settingsSeen.ts`), and where problems go is
 * everyone's. The keys are put in one order, so the same things read back from the database in another order make the
 * same mark.
 *
 * @security every follower - what a person may not see never changes their mark, so it cannot tell them of it
 */
import type { IsoDate, Problem, Role, WorkspaceMember, WorkspaceProblems, WorkspaceView } from '@vikha/domain';
import type { Connection } from './access.ts';
import type { KeptSettings } from './conflict.ts';
import { byText } from './days.ts';
import { builtSeen, peopleReached, type Built, type Viewer } from './seen.ts';
import { withDismissalsTold } from './seenDecisions.ts';
import { problemsSeen } from './seenProblems.ts';
import { rolesSeen } from './rolesTold.ts';
import { membersSeen } from './seatsSeen.ts';
import { settingsSeen, sightOf } from './settingsSeen.ts';

/** What the workspace holds that a page shows. */
export interface Shown {
  /** The workspace's name. */
  readonly name: string;
  /** The workspace's icon, which every member sees beside its name. */
  readonly logo: string | null;
  readonly built: Built;
  /** The team's day, on which the problems of the plan are found. */
  readonly today: IsoDate;
  readonly settings: KeptSettings | null;
  readonly workspace: WorkspaceView | null;
  /** Where problems go: the one part of the workspace's settings every member sees. */
  readonly problems: WorkspaceProblems;
  readonly members: readonly WorkspaceMember[];
  /** The roles the workspace keeps. */
  readonly roles: readonly Role[];
  /** The AI clients the person is shown (`clientsSeen.ts`), as the store lists them. */
  readonly connections: readonly Connection[];
  /** The mark of the agent key kept (`AgentKeyState` of `@vikha/domain`); null while none is, and for all but the owner. */
  readonly agentKey: string | null;
}

/** A built plan, and apart from it the moment its task source was last read; null where none is read. */
interface ReadApart {
  readonly built: Built;
  readonly readAt: string | null;
}

/**
 * The built plan with the moment its task source was last read taken out of it, for a page told that moment beside its
 * mark: a pull that brought nothing new then leaves the mark as it was.
 *
 * @remarks
 * How the pulls go stays in the plan, so one that failed moves the mark. Without a source the moment is of the last
 * change made in Vikha, and stays too. It is everyone's who is sent the plan (`seenFields.ts`).
 */
export function readingApart(built: Built): ReadApart {
  const { asOf, sync } = built.plan;
  if (sync === undefined || asOf === '') return { built, readAt: null };
  return { built: { ...built, plan: { ...built.plan, asOf: '' } }, readAt: asOf };
}

/** What of a client moves the mark: not its last call, or every call would read each open page again, nor who allowed it. */
function clientSeen({ grant, name, rights }: Connection): Pick<Connection, 'grant' | 'name' | 'rights'> {
  return { grant, name, rights };
}

/** What of the settings moves the mark: not when the team's calendar was last read, or every reading would read each open page again. */
function settingsMarked(workspace: WorkspaceView | null): WorkspaceView | null {
  const calendar = workspace?.teamCalendar ?? null;
  return workspace === null || calendar === null
    ? workspace
    : { ...workspace, teamCalendar: { ...calendar, syncedAt: null } };
}

/** The built plan as the viewer's page is answered it, and the problems found in it where it does not tell of them all. */
interface BuiltTold extends Built {
  readonly found: readonly string[];
}

/**
 * The built plan as the viewer's page is answered it: narrowed to them, with what they are told was said of its problems.
 *
 * @remarks
 * Where the check of the norm is off for a project, a week is judged by where each task stands, also one they are not
 * sent: so the problems found are told apart.
 *
 * @perf the problems are found only where something was said of one, or that check is off somewhere
 */
function builtTold({ built, today, settings }: Shown, viewer: Viewer): BuiltTold {
  const seen = builtSeen(built, viewer);
  const by = { today, settings: settings?.settings ?? null, whole: built.plan };
  const problems = (): Problem[] => problemsSeen(seen.plan, viewer, by);
  const isNormOff = built.plan.checks?.some(({ rule, on }) => rule === 'overNorm' && !on) === true;
  const found = isNormOff ? problems().map(({ id }) => id) : [];
  return { ...seen, plan: withDismissalsTold(seen.plan, { whole: built.plan, problems }, viewer.rights), found };
}

/** The value with an object's keys in order; anything else as it is. */
function inOrder(_key: string, value: unknown): unknown {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return value;
  return Object.fromEntries(Object.entries(value).sort(([a], [b]) => byText(a, b)));
}

/** The mark of what the viewer sees of the workspace: `<their rights>.<what they see>`, each digested. */
export function seenMark(shown: Shown, viewer: Viewer, digest: (text: string) => string): string {
  const { name, logo, built, settings, workspace, problems, members, roles, connections, agentKey } = shown;
  const { rights } = viewer;
  const plan = builtTold(shown, viewer);
  const sight = sightOf(rights, peopleReached(built.plan, viewer));
  const shared = settings && { ...settings, settings: settingsSeen(settings.settings, sight) };
  const seats = membersSeen(members, { roles, rights });
  const seen = {
    ...{ name, logo, settings: shared, problems, built: plan, agentKey },
    workspace: rights.may('settings', 'see') ? settingsMarked(workspace) : null,
    members: seats,
    roles: rolesSeen(roles, seats, rights),
    connections: connections.map(clientSeen),
  };
  return [rights.told, seen].map((part) => digest(JSON.stringify(part, inOrder))).join('.');
}
