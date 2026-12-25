// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A person's mark: a digest of their access, then one of everything their page shows, so it changes only when
 * something they may see did.
 *
 * @remarks
 * What is digested is narrowed as each route narrows its answer: the plan to what the person may see (`seen.ts`), the
 * workspace's settings to the settings area, the members to the people area, the connected AI clients to those who may
 * edit the settings; the agent key is given for the workspace's owner alone (`application/changes.ts`); the shared
 * settings are everyone's but for the entries of what they do not see (`settingsSeen.ts`), and where problems go is
 * everyone's. The keys are put in one order, so the same things read back from the database in another order make the
 * same mark.
 *
 * @security every follower - what a person may not see never changes their mark, so it cannot tell them of it
 */
import type { WorkspaceMember, WorkspaceProblems, WorkspaceView } from '@vikha/domain';
import type { Connection } from './access.ts';
import type { KeptSettings } from './conflict.ts';
import { byText } from './days.ts';
import { builtSeen, peopleReached, type Built, type Viewer } from './seen.ts';
import { settingsSeen, sightOf } from './settingsSeen.ts';

/** What the workspace holds that a page shows. */
export interface Shown {
  /** The workspace's name. */
  readonly name: string;
  /** The workspace's icon, which every member sees beside its name. */
  readonly logo: string | null;
  readonly built: Built;
  readonly settings: KeptSettings | null;
  readonly workspace: WorkspaceView | null;
  /** Where problems go: the one part of the workspace's settings every member sees. */
  readonly problems: WorkspaceProblems;
  readonly members: readonly WorkspaceMember[];
  /** The AI clients let in, as the store lists them. */
  readonly connections: readonly Connection[];
  /** The mark of the agent key kept (`AgentKeyState` of `@vikha/domain`); null while none is, and for all but the owner. */
  readonly agentKey: string | null;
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

/** The value with an object's keys in order; anything else as it is. */
function inOrder(_key: string, value: unknown): unknown {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return value;
  return Object.fromEntries(Object.entries(value).sort(([a], [b]) => byText(a, b)));
}

/** The mark of what the viewer sees of the workspace: `<their access>.<what they see>`, each digested. */
export function seenMark(shown: Shown, viewer: Viewer, digest: (text: string) => string): string {
  const { name, logo, built, settings, workspace, problems, members, connections, agentKey } = shown;
  const { access } = viewer;
  const plan = builtSeen(built, viewer);
  const sight = sightOf(viewer, peopleReached(built.plan, viewer));
  const shared = settings && { ...settings, settings: settingsSeen(settings.settings, sight) };
  const seen = {
    ...{ name, logo, settings: shared, problems, built: plan, agentKey },
    workspace: access.areas.settings === 'none' ? null : settingsMarked(workspace),
    members: access.areas.people === 'none' ? null : members,
    connections: access.areas.settings === 'edit' ? connections.map(clientSeen) : null,
  };
  return [access, seen].map((part) => digest(JSON.stringify(part, inOrder))).join('.');
}
