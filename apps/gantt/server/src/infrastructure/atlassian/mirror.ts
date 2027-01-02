// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The chart's mirror of the workspace's Jira projects.
 *
 * @remarks
 * Every item whose «updated» stamp changed since the last pull is fetched again with its whole change history and
 * its worklogs, and kept in the cache folder one file per item, so a pull after the first takes a few seconds.
 *
 * A chosen project the account may no longer see is not read: its items stay as they were, and the pull is told as one
 * that read a part. An item of a project no longer chosen goes, as a deleted one does. Where every project the account
 * may see is chosen, one it no longer sees is no longer chosen: its items go, and come back under the same ids. Every
 * item of a site read before goes ahead of the first of this one: two sites may call their items by the same keys.
 *
 * A status the site listed once is known from then on: the histories go on naming one it lists no more.
 */
import { projectsText } from '@vikha/domain';
import type { PullState, TaskSource } from '../../application/ports.ts';
import { eachOf } from '../../common/eachOf.ts';
import type { JiraCache } from './cache.ts';
import { CachedItems } from './cachedItems.ts';
import { isElsewhere as isOfAnother, type CacheState } from './cacheState.ts';
import { failureOf } from './failure.ts';
import type { JiraApi } from './jira.ts';
import { isLeft, projectKeyOf, projectsTold } from './reading.ts';
import type { ListedStatuses } from './shape.ts';
import type { SiteProjects } from './tasks.ts';

/** Items fetched at once. */
const WORKERS = 6;

/** 2: items carry their worklogs; 3: users carry accountType (app accounts are not people). */
const CACHE_SCHEMA = 3;

/** The tracker's name as a workspace shows it to its people. */
export const TRACKER_NAME = 'Jira';

/** What the log says of a pull that did not find this many of the chosen projects: how many, by no name. */
function partSaid(missed: number): string {
  return missed === 0 ? '' : ` in part, ${String(missed)} of the chosen projects not found`;
}

/**
 * What the pulls before left: the last one's state, whether that was of another site, what is kept of this site's
 * projects and the statuses it listed, and whether the release before several projects read a Jira project of it: by
 * the tasks its state names, or by the settings kept from it where no state is left.
 */
interface Kept {
  readonly state: CacheState;
  readonly before: SiteProjects | null;
  readonly listed: ListedStatuses;
  readonly isElsewhere: boolean;
  readonly isOfBefore: (key: string) => boolean;
}

/** The chart's copy of the Jira projects: the API, the cache on disk, and the minute of each pull. */
export class JiraMirror extends CachedItems implements TaskSource {
  readonly #api: JiraApi;
  readonly #minute: () => string;

  /** The mirror of this API in this cache; `minute` is now in the team's time zone. */
  constructor(api: JiraApi, cache: JiraCache, minute: () => string) {
    super(cache, api.shape, api.connected);
    this.#api = api;
    this.#minute = minute;
  }

  /** Fetch what changed since the last pull; a failure is kept in the cache, beside when it was last pulled. */
  async pull(): Promise<void> {
    try {
      await this.#fetch();
    } catch (error: unknown) {
      this.cache.writeState({ ...this.cache.state(), failure: failureOf(error) });
      throw error;
    }
  }

  /** Why the last pull failed or did not read everything, as the cache keeps it. */
  pullState(): Promise<PullState | null> {
    const { failure, isPart } = this.cache.state();
    return Promise.resolve({ source: TRACKER_NAME, failure: failure ?? (isPart === true ? 'part' : null) });
  }

  /** Fetch what changed since the last pull, forget what was removed, and say so on stderr. */
  async #fetch(): Promise<void> {
    const { site, shape, connected } = this.#api;
    const { state, before, listed, isElsewhere, isOfBefore } = this.#kept();
    const reading = await this.#api.reading(before);
    const index = await this.#api.index(reading);
    const { stamps } = index;
    const fields = reading.fields.join(',');
    const isKnown = state.schema === CACHE_SCHEMA && state.fields === fields && !isElsewhere;
    const known = isKnown ? (state.updated ?? {}) : {};
    const changed = [...stamps].filter(([key, stamp]) => known[key] !== stamp).map(([key]) => key);
    if (isElsewhere) this.cache.clear();
    await eachOf(changed, WORKERS, async (key, failed) => {
      this.cache.save(await this.#api.item(key, reading.fields, failed));
    });
    const { left, removed } = this.#unnamed(stamps, (key) => isLeft(this.cache.item(key), reading));
    for (const key of removed) this.cache.drop(key);
    this.cache.writeState({
      asOf: this.#minute(),
      updated: Object.fromEntries([...Object.entries(known).filter(([key]) => left.has(key)), ...stamps]),
      fetched: changed.length,
      removed: removed.length,
      schema: CACHE_SCHEMA,
      fields,
      projects: projectsTold(reading, index, { site, shape, before, isOfBefore }),
      statuses: { ...listed, ...reading.statuses },
      chosen: projectsText(connected.projects),
      ...(reading.missing.length === 0 ? {} : { isPart: true }),
    });
    const counts = `${String(stamps.size)} items, ${String(changed.length)} fetched, ${String(removed.length)} removed`;
    process.stderr.write(`Jira pulled${partSaid(reading.missing.length)}: ${counts}\n`);
  }

  /** What the pulls before left: the state, what is kept of this site's projects and statuses, and whose the state is. */
  #kept(): Kept {
    const { site, shape } = this.#api;
    const state = this.cache.state();
    const isElsewhere = isOfAnother(state, site);
    const isOld = !isElsewhere && state.projects?.ways === undefined;
    const read = state.updated === undefined ? null : new Set(Object.keys(state.updated).map(projectKeyOf));
    const isOfBefore = (key: string): boolean => isOld && (read?.has(key) ?? shape.way?.by === 'carried');
    const listed = isElsewhere ? {} : (state.statuses ?? {});
    return { state, before: this.cache.projectsOf(site), listed, isElsewhere, isOfBefore };
  }

  /** The kept items the search did not name: those that stay as they were, and those to forget. */
  #unnamed(
    stamps: ReadonlyMap<string, string>,
    isStaying: (key: string) => boolean,
  ): { left: ReadonlySet<string>; removed: string[] } {
    const unnamed = this.cache.keys().filter((key) => !stamps.has(key));
    const left = new Set(unnamed.filter(isStaying));
    return { left, removed: unnamed.filter((key) => !left.has(key)) };
  }
}
