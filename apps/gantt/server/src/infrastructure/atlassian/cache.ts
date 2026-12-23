// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The chart's copy of the Jira project on disk: `<cache>/items/<KEY>.json`, validated, and `<cache>/state.json`.
 *
 * @remarks
 * Each file is written to a temporary name and renamed, so a reader never sees half a file.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { NotConnectedError, type PullState, type TaskSource } from '../../application/ports.ts';
import { byText } from '../../domain/days.ts';
import { PULL_FAILURES } from '../../domain/pullFailure.ts';
import type { SourcedTask } from '../../domain/tasks.ts';
import { ITEM, parsed } from '../parse.ts';
import type { RawItem } from './raw.ts';
import { USUAL_SHAPE, type TrackerShape } from './shape.ts';
import { taskOf } from './tasks.ts';

/**
 * What the last pull left: when, each item's «updated» stamp, how much it fetched and removed, the cache schema and
 * the fields it asked for (a change of either fetches every item again); the site with its projects' names then; and why
 * the pulls since it failed.
 */
const STATE = z.object({
  asOf: z.string().optional(),
  updated: z.record(z.string(), z.string()).optional(),
  fetched: z.number().int().optional(),
  removed: z.number().int().optional(),
  schema: z.number().int().optional(),
  fields: z.string().optional(),
  failure: z.enum(PULL_FAILURES).optional(),
  projects: z.object({ site: z.string(), names: z.record(z.string(), z.string()) }).optional(),
});

/** The state of the cache. */
type CacheState = z.infer<typeof STATE>;

/** Write the text to a temporary file beside the target, then rename it over the target. */
function replaceFile(target: string, temporary: string, text: string): void {
  writeFileSync(temporary, text);
  renameSync(temporary, target);
}

/** The cache folder. */
export class JiraCache {
  readonly #items: string;
  readonly #state: string;

  /** The cache in this folder, its items folder made when missing. */
  constructor(folder: string) {
    this.#items = join(folder, 'items');
    this.#state = join(folder, 'state.json');
    mkdirSync(this.#items, { recursive: true });
  }

  /** The state of the last pull; empty before the first. */
  state(): CacheState {
    return existsSync(this.#state) ? parsed(STATE, readFileSync(this.#state, 'utf8')) : {};
  }

  /** Every item, by file name. */
  items(): RawItem[] {
    const names = readdirSync(this.#items).filter((name) => name.endsWith('.json') && !name.startsWith('.'));
    return names.sort(byText).map((name) => parsed(ITEM, readFileSync(join(this.#items, name), 'utf8')));
  }

  /** Keep an item, validated. */
  save(raw: RawItem): void {
    const item = ITEM.parse(raw);
    replaceFile(join(this.#items, `${item.key}.json`), join(this.#items, `.${item.key}.tmp`), JSON.stringify(item));
  }

  /** Forget an item. */
  drop(key: string): void {
    rmSync(join(this.#items, `${key}.json`), { force: true });
  }

  /** Keep the state of a pull. */
  writeState(state: CacheState): void {
    replaceFile(
      this.#state,
      `${this.#state.slice(0, -'.json'.length)}.tmp`,
      JSON.stringify(STATE.parse(state), null, 1),
    );
  }
}

/** What the chart reads from the cache on disk, whether or not it can pull from Jira. */
export class CachedItems implements Omit<TaskSource, 'pull' | 'pullState'> {
  protected readonly cache: JiraCache;
  readonly #shape: TrackerShape;

  /** The items of this cache, from a site of this shape. */
  constructor(cache: JiraCache, shape: TrackerShape = USUAL_SHAPE) {
    this.cache = cache;
    this.#shape = shape;
  }

  /** The cached items, as tasks. */
  tasks(): Promise<SourcedTask[]> {
    const projects = this.cache.state().projects ?? null;
    return Promise.resolve(this.cache.items().map((raw) => taskOf(raw, this.#shape, projects)));
  }

  /** When the cache was last pulled, `2026-12-03T19:40`; empty before the first pull. */
  pulledAt(): Promise<string> {
    return Promise.resolve(this.cache.state().asOf ?? '');
  }
}

/** What a missing account says when the chart is refreshed. */
const NO_ACCOUNT = 'No tracker account: set its site, project, email and token in the workspace settings';

/** The Jira items without an account: the cache is served, and a pull says what is missing. */
export class NoCredentials extends CachedItems implements TaskSource {
  /** Refused: there is no account to pull with. */
  pull(): Promise<void> {
    return Promise.reject(new NotConnectedError(NO_ACCOUNT));
  }

  /** None: nothing is pulled, so what the cache holds never goes stale. */
  pullState(): Promise<PullState | null> {
    return Promise.resolve(null);
  }
}
