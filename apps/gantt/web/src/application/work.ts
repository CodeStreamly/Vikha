// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Changing the workspace's statuses and types: the save of the settings' «Tasks» (GanttApp's onWorkSave).
 *
 * @remarks
 * A change carries the entry as its form was opened on it, so nobody's change made meanwhile is saved over. GanttApp is
 * answered with the lists as the server has them after the change, and shows those.
 */
import type { WorkAsked, WorkLists } from '@vikha/domain';
import { workAsked, type WindowWork, type WindowWorkChange } from './workChange.ts';
import { orReported } from './fallback.ts';
import { openedAgain, type Opened } from './loadPlan.ts';
import { ConflictError, RequestRefusedError, type ErrorReporter, type PlanSource } from './ports.ts';

/** The workspace's statuses and types at the server. */
export interface WorkStore {
  /**
   * Make one change; resolves with the lists after it.
   *
   * @remarks
   * Rejects with a {@link ConflictError} when the entry is no longer what the page read, with a
   * {@link WorkRefusedError} when work could not go on after it, else with the reason to show.
   */
  change(asked: WorkAsked, comment: string): Promise<WorkLists>;
}

/** Why the server refuses a change, as the settings say it in the reader's words. */
interface WorkRefusal {
  /** What is wrong: `last`, `type`, `empty`, `taken`, `ends`, `tasks`; null when the server names none. */
  readonly kind: string | null;
  /** The type that could not do without the status, by its id; null for any other refusal. */
  readonly type: string | null;
}

/** A change the statuses and types could not be worked by after, with the field it was refused at. */
export class WorkRefusedError extends RequestRefusedError {
  /** The field: `name`, `means`, `statuses`; for a removal `id`, or `to` when tasks need another entry. */
  readonly field: string;
  readonly kind: WorkRefusal['kind'];
  readonly type: WorkRefusal['type'];
  override readonly name = 'WorkRefusedError';

  constructor(field: string, message: string, { kind, type }: WorkRefusal = { kind: null, type: null }) {
    super(message);
    this.field = field;
    this.kind = kind;
    this.type = type;
  }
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

/**
 * Whether somebody changed the lists under the form.
 *
 * @remarks
 * GanttApp checks a draft by the server's own rules before it saves, so a refusal means the lists are others now. A
 * refused meaning is left as it came: the form says it at the field.
 */
function isOvertaken(error: unknown): error is Error {
  return error instanceof ConflictError || (error instanceof WorkRefusedError && error.field !== 'means');
}

/**
 * What the person is told once the page shows the lists as they are.
 *
 * @remarks
 * A removal refused for the tasks that got the entry meanwhile keeps its own words: with the plan read again the form
 * asks where they go.
 */
function toldOf(error: Error): Error {
  const isTold = error instanceof ConflictError || (error instanceof WorkRefusedError && error.field === 'to');
  return isTold ? error : new ConflictError(error.message, { cause: error });
}

/** Makes the changes to the statuses and types, and shows the lists again when somebody else changed them. */
export class WorkKeeper {
  readonly #ports: WorkPorts;
  /** The plan last drawn; null before the first. */
  #opened: Opened | null = null;

  /** A keeper over these ports; nothing is shown yet. */
  constructor(ports: WorkPorts) {
    this.#ports = ports;
  }

  /** Hear what plan is drawn anew. */
  show(opened: Opened | 'loading'): void {
    if (opened !== 'loading') this.#opened = opened;
  }

  /**
   * Make the change GanttApp made to the lists; resolves with the lists as the server has them after it.
   *
   * @throws ConflictError when somebody changed the entry or the lists meanwhile, once the page shows them as they are;
   * else an Error with the reason to show.
   */
  async save(work: WindowWork, change: WindowWorkChange): Promise<WorkLists> {
    try {
      const asked = workAsked(work, change);
      if (asked === null) throw new ConflictError(GONE);
      return await this.#ports.store.change(asked, change.comment);
    } catch (error: unknown) {
      if (!isOvertaken(error)) throw error;
      await orReported(() => this.#again(), this.#ports.reporter, { action: 'read the statuses and types again' });
      throw toldOf(error);
    }
  }

  /** Show the lists as the server has them now. */
  async #again(): Promise<void> {
    const plan = await this.#ports.plan.last();
    if (this.#opened !== null) this.#ports.draw(openedAgain(this.#opened, plan));
  }
}
