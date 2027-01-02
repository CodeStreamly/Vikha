// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The tracker's projects as one is picked for a new project of Vikha: the list its account sees, and the making itself.
 *
 * @remarks
 * What is picked is looked up in the tracker at that moment, so its id, name and key are the tracker's own. The project
 * is on the plan at once; the pull that brings its tasks starts by itself and nobody waits for it: how it ends the plan
 * says, as of any pull.
 *
 * @security the tracker's projects and its token - the list is told only to one who makes projects, judged by the
 *   caller again once the tracker has answered; the token goes to the tracker's own address and into no answer
 */
import type { TrackerListed } from '@vikha/domain';
import type { ProjectMade } from '../domain/makingProjects.ts';
import { listedFor, type PickAsked } from '../domain/pickedProjects.ts';
import type { ProjectShown } from '../domain/projectShown.ts';
import { RefusedError } from '../domain/recording.ts';
import { settingsRunning } from '../domain/settingsRunning.ts';
import { signInRunning, type TrackerSignIn } from '../domain/trackerCheck.ts';
import { originOf, type Workspace } from '../domain/workspace.ts';
import type { AskedAgain, SavingAsker } from './author.ts';
import { NotConnectedError, type ErrorReporter } from './ports.ts';
import { TrackerCheck } from './trackerCheck.ts';
import { TrackerMatchService } from './trackerMatch.ts';
import type { TrackerAccounts } from './trackerPorts.ts';
import type { CopyWorkspace } from './workspace.ts';

/** Why there is no list, and no project of it, where no tracker is connected. */
const NOT_CONNECTED =
  'No tracker is connected to this workspace: its address, account and token are set in the settings';

/** What picking a project needs: the workspace a copy holds, the tracker's accounts, and where a failed pull is told. */
interface PickingOver {
  readonly copy: Pick<CopyWorkspace, 'held' | 'parts' | 'keptBeside'>;
  readonly accounts: TrackerAccounts;
  readonly reporter: ErrorReporter;
}

/** A project of the tracker to make one of, by its key, and what it is to be called. */
export interface KeyPicked extends PickAsked {
  readonly key: string;
}

/** The tracker's projects, over the workspace a copy holds at each call. */
export class TrackerProjectsService {
  readonly #over: PickingOver;

  /** Over this workspace of the copy, asking these accounts. */
  constructor(over: PickingOver) {
    this.#over = over;
  }

  /**
   * Every project the workspace's account sees in the tracker, by name, each taken or not, for whoever asks once the
   * tracker has answered.
   *
   * @throws NotConnectedError when no tracker is connected; RefusedError when it does not answer, saying why; what
   * asking again does.
   */
  async list(asked: AskedAgain): Promise<TrackerListed> {
    const { copy, accounts } = this.#over;
    const [held, signIn] = this.#connected();
    const { fixed, projects } = copy.parts();
    const { who, projects: found } = await accounts.listed(signIn);
    const { rights } = await asked();
    const chosen = settingsRunning(held, fixed).tracker.projects;
    const beside = { known: await projects.known(), chosen, rights };
    return { account: who, projects: listedFor(found, beside) };
  }

  /**
   * Make a project of the tracker's one with this key, by whoever asks once the tracker has answered, and start to read
   * its tasks.
   *
   * @throws NotConnectedError when no tracker is connected; TrackerProjectTakenError when it is taken; RefusedError
   * (its message goes to the form) when the tracker shows no such project; what asking again does, and as any project made.
   */
  async pick(again: AskedAgain<SavingAsker>, { key, ...asked }: KeyPicked, change: ProjectMade): Promise<ProjectShown> {
    const { copy, accounts } = this.#over;
    const [, signIn] = this.#connected();
    if (copy.parts().fixed.project !== undefined) {
      throw new RefusedError("The copy's environment sets which projects of the tracker are read: add this one there");
    }
    const found = await accounts.found(signIn, key);
    if (found === null) {
      throw new RefusedError(`The tracker shows no project ${key} to this account: it is gone, or closed to it`);
    }
    const asker = await again();
    const made = await copy.keptBeside(() => copy.parts().projects.pick(asker, { found, asked }, change));
    void this.#pulled();
    return made;
  }

  /** The workspace held and the account it reads its tracker with. */
  #connected(): readonly [Workspace, TrackerSignIn] {
    const { copy } = this.#over;
    const held = copy.held();
    const isReal = held !== null && originOf(held.settings) !== 'demo';
    const signIn = isReal ? signInRunning(held, copy.parts().fixed) : null;
    if (held === null || signIn === null) throw new NotConnectedError(NOT_CONNECTED);
    return [held, signIn];
  }

  /** The tracker's tasks pulled, a failure told to whoever keeps the server; resolves either way. */
  async #pulled(): Promise<void> {
    const { copy, reporter } = this.#over;
    try {
      await copy.parts().plans.refresh();
    } catch (error: unknown) {
      reporter.report(error, { source: 'project picked' });
    }
  }
}

/** What is asked of the workspace's tracker beside its tasks: who is who, its connection checked, its projects picked. */
export interface TrackerServed {
  readonly match: TrackerMatchService;
  readonly tracker: TrackerCheck;
  readonly trackerProjects: TrackerProjectsService;
}

/** All of them, over the workspace a copy holds. */
export function trackerServed(copy: CopyWorkspace, over: Omit<PickingOver, 'copy'>): TrackerServed {
  return {
    match: new TrackerMatchService(copy),
    tracker: new TrackerCheck(copy, over.accounts),
    trackerProjects: new TrackerProjectsService({ ...over, copy }),
  };
}
