// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Test data: invented Jira items, team and payments (`test/fixtures/`), validated as the server validates real ones,
 * and the stores the use cases need, in memory.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { z } from 'zod';
import type { CostAction, GanttCost, LogEntry } from '@vikha/domain';
import type { Clock, CostsStore, Opened } from '../src/application/ports.ts';
import { unchangedSince } from '../src/domain/conflict.ts';
import { imported, type Imported } from '../src/domain/importing.ts';
import { buildPlan, type Sources } from '../src/domain/plan.ts';
import type { RawPaymentsDoc } from '../src/domain/raw.ts';
import type { SourcedTask } from '../src/domain/tasks.ts';
import type { StoredCost, StoredPayment } from '../src/domain/stored.ts';
import type { Team } from '../src/domain/team.ts';
import type { RawItem } from '../src/infrastructure/atlassian/raw.ts';
import { taskOf } from '../src/infrastructure/atlassian/tasks.ts';
import { TomlTeamFile } from '../src/infrastructure/files.ts';
import { ITEM, parsed, PAYMENTS } from '../src/infrastructure/parse.ts';
import { MemoryPayments, MemoryStore } from './memoryPayments.ts';

export { MemoryPayments } from './memoryPayments.ts';

/**
 * The repository's root, as git names it, for a test that reads a file outside the server (the page, the examples).
 *
 * @remarks
 * Not a relative path: Stryker runs the tests in a copy of the server inside the repository, from which a relative
 * path leads nowhere, while git names the same root for both.
 */
export const REPOSITORY = pathToFileURL(
  `${execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd: import.meta.dirname, encoding: 'utf8' }).trim()}/`,
);

/** The folder of the fixtures. */
export const FIXTURES = new URL('fixtures/', import.meta.url).pathname;

/** The invented Jira items, validated. */
export function rawItems(): RawItem[] {
  const value: unknown = JSON.parse(readFileSync(`${FIXTURES}jira_items.json`, 'utf8'));
  return z.array(ITEM).parse(value);
}

/** The invented Jira items as the task source gives them. */
export function sourcedTasks(): SourcedTask[] {
  return rawItems().map((raw) => taskOf(raw));
}

/** The invented team's file in the fixtures. */
export function teamFile(): TomlTeamFile {
  return new TomlTeamFile(`${FIXTURES}config.toml`);
}

/** The invented team. */
export function team(): Team {
  return teamFile().readNow();
}

/** Every source of the fixtures' plan, on 3 Dec 2026. */
export function sources(over: Partial<Sources> = {}): Sources {
  return {
    tasks: sourcedTasks(),
    links: [],
    team: team(),
    priorities: { 'Acme — Website': 9 },
    today: '2026-12-03',
    asOf: '2026-12-03T19:40',
    taskUrlBase: 'https://example.atlassian.net/browse/',
    ...over,
  };
}

/** The invented payments file, validated. */
export function paymentsDoc(): RawPaymentsDoc {
  return parsed(PAYMENTS, readFileSync(`${FIXTURES}payments.json`, 'utf8'));
}

/** A payments file imported onto the fixtures' plan. */
export function importedDoc(doc: RawPaymentsDoc = paymentsDoc()): Imported {
  return imported(doc, buildPlan(sources()));
}

/** One imported payment by its id. */
export function storedPayment(id: string, got: Imported = importedDoc()): StoredPayment {
  const found = got.payments.find((p) => p.id === id);
  if (found === undefined) throw new RangeError(`no payment ${id} in the fixtures`);
  return found;
}

/** The fixtures' payments imported into memory on 1 Dec 2026. */
export async function loadedPayments(): Promise<MemoryPayments> {
  const store = new MemoryPayments();
  await store.load(importedDoc(), '2026-12-01T10:00');
  return store;
}

/** Values kept in memory, each by two keys. */
export class MemoryPairs<Value> {
  readonly kept = new Map<string, Value>();

  /** The value kept for these two, or null. */
  get(one: string, other: string): Promise<Value | null> {
    return Promise.resolve(this.kept.get(`${one} ${other}`) ?? null);
  }

  /** Keep the value for these two, over the one kept before. */
  put(one: string, other: string, value: Value): Promise<void> {
    this.kept.set(`${one} ${other}`, value);
    return Promise.resolve();
  }
}

/** Procurements in memory, each with its log. */
export class MemoryCosts extends MemoryStore<StoredCost> implements CostsStore {
  readonly logs = new Map<string, LogEntry<CostAction>[]>();
  readonly gone = new Map<string, StoredCost>();

  /** Every id given. */
  ids(): Promise<string[]> {
    return Promise.resolve([...this.logs.keys()]);
  }

  /** The project id each procurement is kept under, deleted ones too. */
  projectIds(): Promise<string[]> {
    return Promise.resolve([...this.stored.values(), ...this.gone.values()].flatMap(({ project }) => project ?? []));
  }

  /** Keep a procurement and log the entry, when it is still at version `seen`. */
  async keep(cost: StoredCost, entry: LogEntry<CostAction>, seen: number): Promise<StoredCost> {
    const id = cost.id ?? '';
    const kept = { ...cost, log: this.#logged({ id, seen }, entry) };
    this.stored.set(id, kept);
    return kept;
  }

  /** Delete a procurement, keeping it aside, and log the entry, when it is still as opened. */
  async remove(opened: Opened, entry: LogEntry<CostAction>): Promise<LogEntry<CostAction>[]> {
    const log = this.#logged(opened, entry);
    const held = this.stored.get(opened.id);
    if (held !== undefined) this.gone.set(opened.id, held);
    this.stored.delete(opened.id);
    return log;
  }

  /** The procurement as deleted, with its log, or null. */
  deleted(id: string): Promise<StoredCost | null> {
    const held = this.gone.get(id);
    return Promise.resolve(held === undefined ? null : { ...held, log: this.logs.get(id) ?? [] });
  }

  /** Bring a deleted procurement back and log the entry, when its log is still as opened. */
  async restore(opened: Opened, entry: LogEntry<CostAction>): Promise<StoredCost> {
    const held = this.gone.get(opened.id);
    if (held === undefined) throw new RangeError(`no deleted procurement ${opened.id}`);
    const back = { ...held, log: this.#logged(opened, entry) };
    this.gone.delete(opened.id);
    this.stored.set(opened.id, back);
    return back;
  }

  /** The log with the entry added, refused when it grew since the record was opened. */
  #logged({ id, seen }: Opened, entry: LogEntry<CostAction>): LogEntry<CostAction>[] {
    const before = this.logs.get(id) ?? [];
    unchangedSince(before, seen, 'procurement');
    const log = [...before, entry];
    this.logs.set(id, log);
    return log;
  }
}

/** A clock stopped on 3 Dec 2026, 14:05. */
export const CLOCK: Clock = { today: () => '2026-12-03', minute: () => '2026-12-03T14:05' };

/** What a new procurement holds before anyone fills it in: no id, vendor, project, end, seats, owner or note. */
const UNFILLED: Pick<GanttCost, 'id' | 'vendor' | 'project' | 'to' | 'seats' | 'owner' | 'note' | 'log'> = {
  id: null,
  vendor: '',
  project: null,
  to: null,
  seats: null,
  owner: null,
  note: '',
  log: [],
};

/** A referral fee of 300 USD paid on 1 Feb 2026 for the first fixture payment, new (no id). */
export function makeFee(over: Partial<GanttCost> = {}): GanttCost {
  const paid = { amount: 300, currency: 'USD', billing: 'once', from: '2026-02-01' } as const;
  return { ...UNFILLED, kind: 'fee', title: 'Referral fee', payments: ['PL-1'], ...paid, ...over };
}
