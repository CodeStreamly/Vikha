// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Changing the workspace's statuses, types and priorities: the save of the settings' «Tasks» (GanttApp's onWorkSave).
 *
 * @remarks
 * A change carries the entry as its form was opened on it, so nobody's change made meanwhile is saved over. GanttApp is
 * answered with the lists as the server has them after the change, and shows those.
 */
import type { PriorityAsked, WorkAsked, WorkLists, WorkPriorities } from '@vikha/domain';
import type { WindowWork, WindowWorkChange } from './windowWork.ts';
import { workAsked } from './workChange.ts';
import { WorkRefusedError } from './workRefusals.ts';
import { orReported } from './fallback.ts';
import { openedAgain, type Opened, type Refreshed } from './loadPlan.ts';
import { ConflictError, type ErrorReporter, type PlanSource } from './ports.ts';

/** The workspace's statuses, types and priorities as the server keeps them. */
export interface KeptLists extends WorkLists, WorkPriorities {}

/** Where the lists are kept. */
export interface WorkStore {
  /**
   * Make one change; resolves with the lists after it.
   *
   * @remarks
   * Rejects with a {@link ConflictError} when the entry is no longer what the page read, with a
   * {@link WorkRefusedError} when work could not go on after it or the tasks are others than were shown, else with the
   * reason to show.
   */
  change(asked: WorkAsked | PriorityAsked, comment: string): Promise<KeptLists>;
}

/** What the keeper works with: the store, the plan as last built, the draw that shows it, and where failures go. */
interface WorkPorts {
  readonly store: WorkStore;
  readonly plan: Pick<PlanSource, 'last'>;
  readonly draw: (opened: Opened) => void;
  readonly reporter: ErrorReporter;
}

/** What a save is refused with when the entry it is of is no more. */
const GONE = 'The statuses and types changed since this page read them';

/** The refusals the lists on the page do not explain: an answer a project lacks, and a person who sees not every project. */
const NOT_OF_THE_LISTS: ReadonlySet<string | null> = new Set(['lacks', 'elsewhere']);

/**
 * Whether the lists, or the tasks in them, are others than the page shows.
 *
 * @remarks
 * GanttApp checks a draft by the server's own rules before it saves, so a refusal means the lists are others now. A
 * refused meaning is not one: the form says it at the field. Nor is an answer a project does not work with: the form
 * marks its task among those it still shows.
 */
function isOvertaken(error: unknown): boolean {
  if (error instanceof ConflictError) return true;
  return error instanceof WorkRefusedError && error.field !== 'means' && !NOT_OF_THE_LISTS.has(error.kind);
}

/** Makes the changes to the lists, and shows the lists again when somebody else changed them. */
export class WorkKeeper {
  readonly #ports: WorkPorts;
  /** The plan last drawn; null before the first. */
  #opened: Opened | null = null;
  /** The priority the page was last told a new task gets; null when it was told of none. */
  #first: string | null = null;

  /** A keeper over these ports; nothing is shown yet. */
  constructor(ports: WorkPorts) {
    this.#ports = ports;
  }

  /** Hear what plan is drawn anew. */
  show(opened: Opened | 'loading'): void {
    if (opened === 'loading') return;
    this.#opened = opened;
    this.#first = opened.plan?.work?.priority ?? null;
  }

  /** The plan GanttApp refreshes to, the priority a new task gets heard on its way there. */
  async refreshed(pulling: Promise<Refreshed>): Promise<Refreshed> {
    const refreshed = await pulling;
    this.#first = refreshed.data.work?.priority ?? null;
    return refreshed;
  }

  /**
   * Make the change GanttApp made to the lists; resolves with the lists as the server has them after it.
   *
   * @throws ConflictError when somebody changed the entry meanwhile, WorkRefusedError as the store refused it, each once
   * the page shows the lists as they are; ComingLaterError for what the server does not keep; else an Error with the
   * reason to show.
   */
  async save(work: WindowWork, change: WindowWorkChange): Promise<KeptLists> {
    try {
      const asked = workAsked(work, change, this.#first);
      if (asked === null) throw new ConflictError(GONE);
      const kept = await this.#ports.store.change(asked, change.comment);
      this.#first = kept.priority;
      return kept;
    } catch (error: unknown) {
      if (!isOvertaken(error)) throw error;
      await orReported(() => this.#again(), this.#ports.reporter, { action: 'read the statuses and types again' });
      throw error;
    }
  }

  /** Show the lists as the server has them now. */
  async #again(): Promise<void> {
    const plan = await this.#ports.plan.last();
    if (this.#opened !== null) this.#ports.draw(openedAgain(this.#opened, plan));
  }
}
