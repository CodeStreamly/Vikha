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
import { z } from 'zod';
import { PROJECT_WAY } from '../../common/workspaceSettings.ts';
import { byText } from '../../domain/days.ts';
import { ITEM, parsed } from '../parse.ts';
import { errorName } from '../telemetry/stderr.ts';
import { stateChecked, stateIn, type CacheState } from './cacheState.ts';
import type { RawItem } from './raw.ts';
import type { SiteProjects } from './tasks.ts';

/** What tells each project, by its id, in the file of its own: of this site only. */
const TOLD = z.object({ site: z.string(), ways: z.record(z.string(), PROJECT_WAY) });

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
  readonly #saved = new Set<string>();

  /** The cache in this folder, its items folder made when missing. */
  constructor(folder: string) {
    this.#items = join(folder, 'items');
    this.#state = join(folder, 'state.json');
    this.#told = join(folder, 'projects.json');
    mkdirSync(this.#items, { recursive: true });
  }

  /** The state of the last pull; empty before the first. */
  state(): CacheState {
    return existsSync(this.#state) ? stateIn(readFileSync(this.#state, 'utf8')) : {};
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

  /** The text of the item kept under this key, JSON. */
  textOf(key: string): string {
    return readFileSync(join(this.#items, `${key}.json`), 'utf8');
  }

  /** The item kept under this key. */
  item(key: string): RawItem {
    return parsed(ITEM, this.textOf(key));
  }

  /** Keep an item, validated. */
  save(raw: RawItem): void {
    const item = ITEM.parse(raw);
    replaceFile(join(this.#items, `${item.key}.json`), join(this.#items, `.${item.key}.tmp`), JSON.stringify(item));
    this.#saved.add(item.key);
  }

  /** The keys of the items saved since this was last asked. */
  takeSaved(): string[] {
    const saved = [...this.#saved];
    this.#saved.clear();
    return saved;
  }

  /** Forget an item. */
  drop(key: string): void {
    rmSync(join(this.#items, `${key}.json`), { force: true });
  }

  /** Keep the state of a pull, and what tells each project in the file of its own where the state says it. */
  writeState(state: CacheState): void {
    const { site, ways } = state.projects ?? {};
    if (ways !== undefined) this.#replace(this.#told, TOLD.parse({ site, ways }));
    this.#replace(this.#state, stateChecked(state));
  }

  /** Keep an item as its text says it, validated. */
  saveText(text: string): void {
    this.save(parsed(ITEM, text));
  }

  /**
   * Forget every item, and the state but for whose projects they were.
   *
   * @remarks
   * The state goes first, its site staying: an item left behind when this is cut off is never taken for another site's.
   */
  clear(): void {
    const { projects } = this.state();
    this.writeState({ projects });
    for (const key of this.keys()) this.drop(key);
  }

  /** Write the value over one of the folder's own files. */
  #replace(file: string, value: unknown): void {
    replaceFile(file, `${file}.tmp`, JSON.stringify(value, null, 1));
  }
}
