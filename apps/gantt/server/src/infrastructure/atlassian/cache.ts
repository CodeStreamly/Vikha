// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The chart's copy of the Jira projects on disk: `<cache>/items/<KEY>.json`, validated, `<cache>/state.json`, and what
 * tells each project once more in `<cache>/projects.json`.
 *
 * @remarks
 * Each file is written to a temporary name and renamed, so a reader never sees half a file.
 *
 * What tells each project is in two files because the release before several projects writes the state anew without it:
 * after a return to that release and forward again it is read from the file of its own, which that release never
 * touches. Told anew, a project could get another id, and what is kept under the old one would be of no project.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PULL_FAILURES } from '@vikha/domain';
import { z } from 'zod';
import { PROJECT_WAY } from '../../common/workspaceSettings.ts';
import { NotConnectedError, type PullState, type TaskSource } from '../../application/ports.ts';
import { byText } from '../../domain/days.ts';
import type { SourcedTask } from '../../domain/tasks.ts';
import { ITEM, parsed } from '../parse.ts';
import { errorName } from '../telemetry/stderr.ts';
import type { RawItem } from './raw.ts';
import { USUAL_SHAPE, type TrackerShape } from './shape.ts';
import { taskOf, type SiteProjects } from './tasks.ts';

/**
 * What the last pull left: when, each item's «updated» stamp, how much it fetched and removed, the cache schema and
 * the fields it asked for (a change of either fetches every item again); the site with what tells its projects and their
 * names when last read; whether the last pull read only a part of the projects chosen; and why the pulls since it failed.
 *
 * @remarks
 * What tells each project is kept in this folder alone: lost with it, it is decided again from the tasks.
 *
 * A part is a mark of its own and no kind of `failure`: the release before, which an update that does not start goes
 * back to, refuses a kind it does not know.
 */
const STATE = z.object({
  asOf: z.string().optional(),
  updated: z.record(z.string(), z.string()).optional(),
  fetched: z.number().int().optional(),
  removed: z.number().int().optional(),
  schema: z.number().int().optional(),
  fields: z.string().optional(),
  failure: z.enum(PULL_FAILURES).optional(),
  isPart: z.boolean().optional(),
  projects: z
    .object({
      site: z.string(),
      names: z.record(z.string(), z.string()),
      own: z.record(z.string(), z.string()).optional(),
      way: PROJECT_WAY.optional(),
      ways: z.record(z.string(), PROJECT_WAY).optional(),
    })
    .optional(),
});

/** What tells each project, by its id, in the file of its own: of this site only. */
const TOLD = z.object({ site: z.string(), ways: z.record(z.string(), PROJECT_WAY) });

/** The state of the cache. */
type CacheState = z.infer<typeof STATE>;

/** Write the text to a temporary file beside the target, then rename it over the target. */
function replaceFile(target: string, temporary: string, text: string): void {
  writeFileSync(temporary, text);
  renameSync(temporary, target);
}

/** What the log says of the projects' file that could not be read: the kind of the error, and nothing of the file. */
function unreadLine(error: unknown): string {
  return `What tells each Jira project was not read and is decided again: ${errorName(error)}\n`;
}

/** The cache folder. */
export class JiraCache {
  readonly #items: string;
  readonly #state: string;
  readonly #told: string;

  /** The cache in this folder, its items folder made when missing. */
  constructor(folder: string) {
    this.#items = join(folder, 'items');
    this.#state = join(folder, 'state.json');
    this.#told = join(folder, 'projects.json');
    mkdirSync(this.#items, { recursive: true });
  }

  /** The state of the last pull; empty before the first. */
  state(): CacheState {
    return existsSync(this.#state) ? parsed(STATE, readFileSync(this.#state, 'utf8')) : {};
  }

  /** What is kept of this site's projects, by the state and by the file of its own; null when nothing is. */
  projectsOf(site: string): SiteProjects | null {
    const { projects } = this.state();
    const kept = projects?.site === site ? projects : null;
    const ways = kept?.ways ?? this.#waysOf(site);
    return kept === null && ways === undefined ? null : { names: {}, ...kept, site, ways };
  }

  /** What tells this site's projects, by the file of its own; nothing where it is missing, unreadable or another site's. */
  #waysOf(site: string): SiteProjects['ways'] {
    if (!existsSync(this.#told)) return undefined;
    try {
      const told = parsed(TOLD, readFileSync(this.#told, 'utf8'));
      return told.site === site ? told.ways : undefined;
    } catch (error: unknown) {
      process.stderr.write(unreadLine(error));
      return undefined;
    }
  }

  /** The key of every item kept, sorted by its file's name. */
  keys(): string[] {
    const names = readdirSync(this.#items).filter((name) => name.endsWith('.json') && !name.startsWith('.'));
    return names.sort(byText).map((name) => name.slice(0, -'.json'.length));
  }

  /** The item kept under this key. */
  item(key: string): RawItem {
    return parsed(ITEM, readFileSync(join(this.#items, `${key}.json`), 'utf8'));
  }

  /** Every item, by file name. */
  items(): RawItem[] {
    return this.keys().map((key) => this.item(key));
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

  /** Keep the state of a pull, and what tells each project in the file of its own where the state says it. */
  writeState(state: CacheState): void {
    const { site, ways } = state.projects ?? {};
    if (ways !== undefined) this.#replace(this.#told, TOLD.parse({ site, ways }));
    this.#replace(this.#state, STATE.parse(state));
  }

  /** Write the value over one of the folder's own files. */
  #replace(file: string, value: unknown): void {
    replaceFile(file, `${file}.tmp`, JSON.stringify(value, null, 1));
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
const NO_ACCOUNT = 'No tracker account: set its site, email and token in the workspace settings';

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

/** The Jira items of an account with no project chosen: the cache is served, and a pull has nothing to bring. */
export class NothingChosen extends CachedItems implements TaskSource {
  /** Done at once. */
  pull(): Promise<void> {
    return Promise.resolve();
  }

  /** None: nothing is pulled, so what the cache holds never goes stale. */
  pullState(): Promise<PullState | null> {
    return Promise.resolve(null);
  }
}
