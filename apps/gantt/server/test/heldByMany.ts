// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** A workspace held by several servers at once, for the tests of what each of them draws and reads again. */
import type { PlanSources } from '../src/application/planSources.ts';
import { PlanService } from '../src/application/refresh.ts';
import type { OwnTasks } from '../src/domain/ownTasks.ts';
import { MemoryTasks } from './memoryTasks.ts';
import { MemoryWork } from './memoryWork.ts';
import { makePlanSources } from './moneyServices.ts';
import { makeHarbor } from './ownProjects.ts';
import { makeOwnTask, makeTold } from './ownTasks.ts';
import { MemoryProjects } from './projects.ts';
import { MemoryPayments } from './support.ts';

/** A save another server makes. */
export type Save = (held: HeldByMany) => void;

/** The save that keeps the task under this key, with these comments. */
export const keeping =
  (key: string, ...said: readonly string[]): Save =>
  (held) => {
    held.keep(key, ...said);
  };

/** A workspace several servers hold: its stores, the number of the last change told, and how often its tasks were read. */
export class HeldByMany {
  readonly work = new MemoryWork();
  readonly projects = new MemoryProjects([makeHarbor()]);
  readonly tasks = new MemoryTasks(this.work, this.projects);
  change = 0;
  reads = 0;
  /** What another server does while the tasks are read; nothing unless a test says. */
  meanwhile: () => void = () => undefined;

  /** Holding «Checkout» of «Harbor», with nothing said on it. */
  constructor() {
    this.keep('ACME-1');
  }

  /** Keep the task under this key, with these comments. */
  keep(key: string, ...said: readonly string[]): void {
    const comments = said.map((text) => ({ id: text, text, by: 'pm-1', at: '2026-12-03T14:05' }));
    const task = makeOwnTask(key);
    this.tasks.kept.set(key, { ...makeTold(task, { comments }), task });
  }

  /** Make the save and tell of it, as the database does both at once. */
  readonly told = (save: Save = () => undefined): Promise<void> => {
    save(this);
    this.change += 1;
    return Promise.resolve();
  };

  /** The plan of one more server, over these sources too. */
  server(over: Partial<PlanSources> = {}): PlanService {
    return new PlanService(this.sources(over));
  }

  /** What the plan of a server is drawn from, these instead where given. */
  sources(over: Partial<PlanSources> = {}): PlanSources {
    const all = async (): Promise<OwnTasks> => {
      this.reads += 1;
      const tasks = await this.tasks.all();
      this.meanwhile();
      return tasks;
    };
    const kept = { projects: this.projects, work: this.work, ownTasks: { all } };
    const lastChange = (): Promise<number> => Promise.resolve(this.change);
    return { ...makePlanSources(new MemoryPayments()), ...kept, lastChange, ...over };
  }
}
