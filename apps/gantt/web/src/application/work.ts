// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Changing the workspace's statuses and types: the save of the settings' «Tasks» (GanttApp's onWorkSave).
 *
 * @remarks
 * GanttApp puts its own lists in place once a save is kept and hears nothing of the server's: an entry added there goes
 * by an id the page made up until the plan is read again, which waits for the settings to close. So the page keeps here
 * which entry of the server's each such id is, and the lists as the person was last shown them, over which the next
 * change is asked. Lists read again under an open form go by the page's ids too: GanttApp finds the form's entry by it.
 */
import type { WorkAsked, WorkLists } from '@vikha/domain';
import { workAsked, workKept, workShown, workUnder, type WindowWork, type WindowWorkChange } from './workChange.ts';
import { orReported } from './fallback.ts';
import type { WindowTask } from './ownTaskChange.ts';
import { openedAgain, type Opened, type Refreshed } from './loadPlan.ts';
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

/** A change the statuses and types could not be worked by after, with the field it was refused at. */
export class WorkRefusedError extends RequestRefusedError {
  /** The field: `name`, `means`, `statuses`; for a removal `id`, or `to` when tasks need another entry. */
  readonly field: string;
  override readonly name = 'WorkRefusedError';

  constructor(field: string, message: string) {
    super(message);
    this.field = field;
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
 * GanttApp checks a draft by the server's own rules before it saves, so a refusal means the lists are others now; but
 * for a status's meaning, which its form lets the last status to start or to finish work in give up.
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

/**
 * Refuses what the server does not keep.
 *
 * @knownIssue scope - the settings offer fields of the workspace's own, which Vikha does not keep yet: a save of one is
 * refused with its reason (#503)
 * @knownIssue scope - the settings offer to say that a type is no work, which Vikha does not keep yet: a save that says
 * so is refused with its reason (#445)
 */
function refuseUnkept({ types }: WindowWork, { list, id }: WindowWorkChange): void {
  if (list === 'fields') throw new Error('Fields of your own are not kept in Vikha yet');
  const { means = 'work' } = types.find((type) => type.id === id) ?? {};
  if (means !== 'work') throw new Error('What a type means is not kept in Vikha yet: leave it as work');
}

/** The statuses and types the page shows, and the changes made to them. */
export class WorkKeeper {
  readonly #ports: WorkPorts;
  /** The plan last drawn; null before the first. */
  #opened: Opened | null = null;
  /** The lists as the person was last shown them, by the server's ids. */
  #shown: WorkLists = { statuses: [], types: [] };
  /** The server's id of each entry added on this page, by the id the page made up for it. */
  readonly #ids = new Map<string, string>();
  /** The server's id of an entry, by the id the page goes by. */
  readonly #idOf = (id: string): string => this.#ids.get(id) ?? id;

  /** A keeper over these ports; nothing is shown yet. */
  constructor(ports: WorkPorts) {
    this.#ports = ports;
  }

  /** A task by the server's ids of its status and its type, which may go by those the page made up. */
  idsKept(task: WindowTask): WindowTask {
    const { kind, state } = task;
    return {
      ...task,
      ...(typeof kind === 'string' ? { kind: this.#idOf(kind) } : {}),
      ...(typeof state === 'string' ? { state: this.#idOf(state) } : {}),
    };
  }

  /** Hear what plan is drawn anew: its lists are what the next change is made over. */
  show(opened: Opened | 'loading'): void {
    if (opened === 'loading') return;
    this.#opened = opened;
    const work = opened.plan?.work;
    if (work !== undefined) this.#shown = workUnder(work, this.#idOf);
  }

  /** The plan GanttApp refreshes to, its lists heard on their way there. */
  async refreshed(pulling: Promise<Refreshed>): Promise<Refreshed> {
    const refreshed = await pulling;
    this.#shown = refreshed.data.work ?? this.#shown;
    return refreshed;
  }

  /**
   * Make the change GanttApp made to the lists.
   *
   * @throws ConflictError when somebody changed the entry or the lists meanwhile, once the page shows them as they are;
   * else an Error with the reason to show.
   */
  async save(work: WindowWork, change: WindowWorkChange): Promise<void> {
    refuseUnkept(work, change);
    try {
      await this.#change(work, change);
    } catch (error: unknown) {
      if (!isOvertaken(error)) throw error;
      await orReported(() => this.#again(), this.#ports.reporter, { action: 'read the statuses and types again' });
      throw toldOf(error);
    }
  }

  async #change(work: WindowWork, change: WindowWorkChange): Promise<void> {
    const asked = workAsked(this.#shown, { work, change, idOf: this.#idOf });
    if (asked === null) throw new ConflictError(GONE);
    const kept = workKept(await this.#ports.store.change(asked, change.comment), asked);
    if (kept !== null) this.#ids.set(change.id, kept.entry.id);
    this.#shown = workShown(this.#shown, asked, kept);
  }

  /** Show the lists as the server has them now, each entry added on this page still under the page's id. */
  async #again(): Promise<void> {
    const plan = await this.#ports.plan.last();
    if (this.#opened === null) return;
    const own = new Map([...this.#ids].map(([page, server]) => [server, page]));
    const work = plan.work && { work: workUnder(plan.work, (id) => own.get(id) ?? id) };
    this.#ports.draw(openedAgain(this.#opened, { ...plan, ...work }));
  }
}
