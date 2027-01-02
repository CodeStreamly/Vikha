// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A plan whose pulls end when a test says so, the tasks of «Harbor» saved over it, and the rights of Dana, a manager of
 * its workspace, over that very plan, as a server holds them.
 */
import { workspaceMember, type WorkspaceMember } from '@vikha/domain';
import type { OwnTasksService } from '../src/application/ownTasks.ts';
import { PlanService } from '../src/application/refresh.ts';
import { TeamAccess } from '../src/application/teamAccess.ts';
import { makeSeedTeam, openKeptCopy } from './copying.ts';
import { makeEmail } from './factories.ts';
import { MemoryMembers } from './memoryMembers.ts';
import { MemoryTasks, tasksOver } from './memoryTasks.ts';
import { makePlanSources } from './moneyServices.ts';
import { makeHarbor } from './ownProjects.ts';
import { MemoryProjects } from './projects.ts';
import { loadedPayments } from './support.ts';
import { makeWorkspaceSettings } from './workspaces.ts';

/** The plan, its pulls, and who Dana is in its workspace. */
export interface Pulling {
  readonly plans: PlanService;
  readonly team: TeamAccess;
  readonly tasks: OwnTasksService;
  /** Ask for a pull and wait until it has begun; what ends it, which answers once it has ended. */
  readonly pullBegun: () => Promise<() => Promise<void>>;
  /** Keep Dana as the owner, Nadia, sets her. */
  readonly setDana: (over: Partial<WorkspaceMember>) => Promise<void>;
}

/** The plan as built once, in Nadia's workspace; never where it cannot be drawn. */
export async function makePulling({ isDrawn = true } = {}): Promise<Pulling> {
  const begun: (() => void)[] = [];
  const sources = makePlanSources(await loadedPayments());
  const pull = (): Promise<void> => new Promise((ended) => void begun.push(ended));
  const tasks = Object.assign(sources.tasks, { pull });
  if (!isDrawn) tasks.tasks = () => Promise.reject(new Error('The tasks cannot be read'));
  const projects = new MemoryProjects([makeHarbor()]);
  const ownTasks = new MemoryTasks(undefined, projects);
  const plans = new PlanService({ ...sources, tasks, projects, ownTasks });
  const settings = makeWorkspaceSettings({ team: makeSeedTeam(), owner: makeEmail('nadia') });
  const [{ copy }, members] = [await openKeptCopy({ settings }), new MemoryMembers()];
  const held = { held: () => copy.held(), nameRead: () => copy.nameRead(), team: () => copy.team() };
  const setDana: Pulling['setDana'] = (over) => {
    const member = workspaceMember({ email: makeEmail(), person: 'dev-1', role: 'manager', ...over });
    return members.keep('workspace-1', { member, by: makeEmail('nadia'), note: '' });
  };
  await setDana({});
  if (isDrawn) await plans.last();
  const pullBegun: Pulling['pullBegun'] = async () => {
    const pulled = plans.refresh();
    while (begun.length === 0) await new Promise(setImmediate);
    const end = begun.pop();
    return async () => {
      end?.();
      await pulled;
    };
  };
  const team = new TeamAccess({ ...held, parts: () => ({ plans }) }, members);
  return { plans, team, tasks: tasksOver(ownTasks, { plans, clock: sources.clock }), pullBegun, setDana };
}
