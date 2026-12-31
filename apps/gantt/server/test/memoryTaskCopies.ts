// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What a pull leaves, invented, and the lasting copy of a workspace's tracker tasks in memory, as the database keeps it. */
import type {
  NotKept,
  PullBrought,
  PullFound,
  PullKept,
  PullTold,
  Taking,
  TaskCopies,
} from '../src/application/taskCopyPorts.ts';
import { isSameRead, type TrackerRead } from '../src/domain/trackerRead.ts';

/** What Acme's workspace reads its tracker for: both its projects. */
export const ACME_READ: TrackerRead = { site: 'https://acme.example', projects: ['ACME', 'LUM'] };

/** A pull of these tasks over none, with these differences; a task's text holds its key alone. */
export function makePull(keys: readonly string[] = ['ACME-1', 'LUM-1'], over: Partial<PullBrought> = {}): PullBrought {
  return {
    ...{ before: 0, readFor: ACME_READ, keys, brought: keys },
    ...{ bodyOf: (key) => JSON.stringify({ key }), state: '{"schema":3}' },
    ...{ asOf: '2026-12-03T19:40', isPart: false },
    ...over,
  };
}

/** A kept task: its JSON, and the pull that brought it. */
interface KeptTask {
  readonly pull: number;
  readonly body: string;
}

/** The pulls kept, and what was asked of them. */
export class MemoryTaskCopies implements TaskCopies {
  /** Each task kept, by its key. */
  readonly held = new Map<string, KeptTask>();
  /** Each read after a pull, by the number it was asked after, and each pull kept, by the tasks it brought. */
  readonly calls: string[] = [];
  /** How many times the last pull was asked for. */
  questions = 0;
  /** What the workspace reads its tracker for by now, as its settings say. */
  readFor: TrackerRead = ACME_READ;
  /** What every call fails with; null while it answers. */
  failure: Error | null = null;
  /** What a pull waits for before it is kept; at once when nothing is said. */
  keeping: Promise<void> = Promise.resolve();
  /** How many of the next pulls to keep are told that another was kept before them. */
  overtaken = 0;
  #last: PullKept | null = null;
  #state = '{}';

  /** The number of the last pull kept; 0 before the first. */
  get pull(): number {
    return this.#last?.pull ?? 0;
  }

  /** The last pull kept. */
  last(): Promise<PullKept | null> {
    this.questions += 1;
    return this.#answered(this.#last);
  }

  /** What came after this pull, handed over a task at a time. */
  async after<T>(pull: number, begin: (found: PullFound) => Taking<T>): Promise<T> {
    this.calls.push(`after ${String(pull)}`);
    const last = await this.#answered(this.#last);
    if (last === null) throw new Error('no pull was kept');
    const taking = begin({ ...last, keys: [...this.held.keys()], state: this.#state });
    for (const [key, { pull: at, body }] of this.held) if (at > pull) taking.take([{ key, body }]);
    return taking.done();
  }

  /** The pull kept as the next one, unless another was, or it was read for something else. */
  async keep({ before, readFor, keys, brought, bodyOf, state, asOf, isPart }: PullBrought): Promise<number | NotKept> {
    this.calls.push(['keep', ...brought].join(' '));
    await this.keeping;
    await this.#answered(null);
    if (!isSameRead(readFor, this.readFor)) return 'elsewhere';
    if (before !== this.pull || this.overtaken-- > 0) return 'behind';
    const pull = before + 1;
    [this.#last, this.#state] = [{ pull, asOf, isPart, failure: null }, state];
    for (const key of [...this.held.keys()].filter((held) => !keys.includes(held))) this.held.delete(key);
    for (const key of brought) this.held.set(key, { pull, body: bodyOf(key) });
    return pull;
  }

  /** How a pull that left the tasks went, unless another was kept, or it was read for something else. */
  async tell({ before, readFor, went }: PullTold): Promise<void> {
    this.calls.push('failure' in went ? `failed ${went.failure}` : `as before at ${went.asOf}`);
    const last = (await this.#answered(this.#last)) ?? { pull: 0, asOf: '', isPart: false, failure: null };
    if (before !== last.pull || !isSameRead(readFor, this.readFor)) return;
    this.#last = 'failure' in went ? { ...last, ...went } : { pull: last.pull, ...went, failure: null };
  }

  /** The answer, or the failure. */
  #answered<T>(answer: T): Promise<T> {
    return this.failure === null ? Promise.resolve(answer) : Promise.reject(this.failure);
  }
}
