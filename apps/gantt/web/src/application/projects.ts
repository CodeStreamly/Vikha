// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Making a project, in Vikha itself or of one of the tracker's, changing one, and choosing the priorities it works with:
 * the save of the project's window (GanttApp's onProjectSave).
 *
 * @remarks
 * A project is known by its id, so its payments and tasks stay on it; what changed and the day the old name stopped are
 * the server's to say.
 */
import type { GanttProject, PriorityChoice, PriorityGiving, TrackerListed } from '@vikha/domain';
import type { GanttAppProps } from '../../../design-system/index.d.ts';
import { ComingLaterError } from './comingLater.ts';
import { givingAsked, type WindowGiving } from './priorityChange.ts';
import { NO_SETS } from './windowWork.ts';

/** GanttApp's save of the project's window. */
type OnProjectSave = NonNullable<GanttAppProps['onProjectSave']>;

/** What the window says of a project that Vikha does not keep. */
interface NotKept {
  /** The pages it hides from its side menu. */
  readonly pagesOff?: readonly string[];
  /** Of a new one: whether it runs or is in presale. */
  readonly stage?: { readonly stage: string | null };
  /** The set of types and statuses it works by; null for all of the workspace's. */
  readonly workSet?: string | null;
}

/** What the window hands back with a project beside what GanttApp's own type of the save names. */
interface HandedBack extends NotKept, Partial<Pick<GanttProject, 'priority' | 'team'>> {
  /** The history it was opened with, when the viewer may read it. */
  readonly log?: readonly unknown[];
  /** The priorities it works with; null for all of the workspace's. */
  readonly priorities?: PriorityChoice | null;
}

/** The project as the window hands it back. */
export type WindowProject = Parameters<OnProjectSave>[0] & HandedBack;

/** The change as the window sends it: who, why and in words what; of the priorities, what they were and where tasks go. */
export interface WindowProjectChange extends WindowGiving {
  readonly action: `project.${'add' | 'edit' | 'restore'}` | 'priority.give' | 'set.give';
  /** The place in the history of the step put back. */
  readonly step?: number;
  readonly by?: string | null;
  readonly comment: string;
  readonly summary: string;
  readonly before?: unknown;
}

/** The project as GanttApp puts it in the place of the one it held. */
type SavedProject = Omit<WindowProject, 'id' | keyof HandedBack> &
  Pick<HandedBack, 'priorities'> &
  Pick<GanttProject, 'id' | 'priority' | 'team' | 'log'>;

/** The project that holds a name: what it is called, and whether it only had that name before. */
export interface NameHolder {
  readonly name: string;
  readonly former: boolean;
}

/** A name refused as another project has it or had it, which GanttApp tells by its `kind` and says at its field. */
export class NameTakenError extends Error {
  readonly kind: 'name-taken';
  /** The name refused, as GanttApp reads it. */
  override readonly name: string;
  /** The project that holds it; null when the viewer does not see that project. */
  readonly holder: NameHolder | null;

  constructor(message: string, name: string, holder: NameHolder | null) {
    super(message);
    this.kind = 'name-taken';
    this.name = name;
    this.holder = holder;
  }
}

/** A project of the tracker's refused as another project reads it already, which GanttApp tells by its `kind`. */
export class TrackerTakenError extends Error {
  readonly kind: 'jira-taken';
  override readonly name = 'TrackerTakenError';
  /** The name of the project that reads it; null when the viewer does not see that project. */
  readonly holder: string | null;

  constructor(message: string, holder: string | null) {
    super(message);
    this.kind = 'jira-taken';
    this.holder = holder;
  }
}

/** A step to put back that the project's history does not have, which GanttApp tells by its `kind`: it reads again. */
export class StepGoneError extends Error {
  readonly kind: 'step-gone';
  override readonly name = 'StepGoneError';

  constructor(message: string) {
    super(message);
    this.kind = 'step-gone';
  }
}

/** Where the projects made in Vikha, and what every project is called, are kept. */
export interface ProjectsStore {
  /** The tracker's projects to make one of, until `signal` ends the reading; rejects with the reason to show. */
  offered(signal: AbortSignal): Promise<TrackerListed>;
  /** Make the project; resolves to it as kept, with its id, rejects with the reason to show. */
  add(project: WindowProject, change: WindowProjectChange): Promise<Partial<GanttProject> & Pick<GanttProject, 'id'>>;
  /** Keep the project's name, code, former names and own days, or put back what a step changed; resolves to it as kept, rejects with the reason to show. */
  rename(id: string, project: WindowProject, change: WindowProjectChange): Promise<Partial<GanttProject>>;
  /** Give the project the priorities it works with; resolves to it as kept, rejects with a {@link WorkRefusedError} when they, or its tasks, do not allow it. */
  give(id: string, asked: PriorityGiving, change: WindowProjectChange): Promise<Partial<GanttProject>>;
}

/** What Vikha does not keep of this save, as it is refused; null when it keeps all of it. */
function notKept({ id, pagesOff = [], stage, workSet }: WindowProject, { action }: WindowProjectChange): string | null {
  if (pagesOff.length > 0) return 'Vikha does not keep which pages a project hides yet';
  if (id === null && stage?.stage === 'presale') return 'Vikha does not keep a project in presale yet';
  return action === 'set.give' || typeof workSet === 'string' ? NO_SETS : null;
}

/** What the store keeps of this save; a project given all of the workspace's priorities is answered with no choice. */
async function keptBy(
  store: ProjectsStore,
  project: WindowProject,
  change: WindowProjectChange,
): Promise<Omit<Partial<GanttProject>, 'priorities'> & Pick<GanttProject, 'id'> & Pick<HandedBack, 'priorities'>> {
  const { id, priorities } = project;
  if (id === null) return store.add(project, change);
  if (change.action !== 'priority.give') return { ...(await store.rename(id, project, change)), id };
  return { priorities: null, ...(await store.give(id, givingAsked(priorities, change), change)), id };
}

/**
 * Keep what the window made or changed; resolves to the whole project, which GanttApp puts in place of the one it held.
 *
 * @throws ComingLaterError for what Vikha does not keep, before anything of the save is sent.
 */
export async function saveProject(
  store: ProjectsStore,
  project: WindowProject,
  change: WindowProjectChange,
): Promise<SavedProject> {
  const refused = notKept(project, change);
  if (refused !== null) throw new ComingLaterError(refused);
  const { log: _log, pagesOff: _pages, stage: _stage, workSet: _set, ...held } = project;
  return { priority: 0, team: [], ...held, ...(await keptBy(store, project, change)) };
}
