// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The tasks as the chart reads them from the cache on disk, and the sources that have nothing to pull with.
 *
 * @remarks
 * The cache may hold what was read for a site or a project the workspace has let go since: until the next pull forgets
 * its items, they are not shown.
 */
import { projectsText } from '@vikha/domain';
import { NotConnectedError, type PullState, type TaskSource } from '../../application/ports.ts';
import type { SourcedTask } from '../../domain/tasks.ts';
import type { TrackerRead } from '../../domain/trackerRead.ts';
import type { JiraCache } from './cache.ts';
import { isElsewhere, type CacheState } from './cacheState.ts';
import { projectKeyOf } from './reading.ts';
import { USUAL_SHAPE, type TrackerShape } from './shape.ts';
import { taskOf } from './tasks.ts';

/**
 * Which of the items kept are of what is connected now, by their keys.
 *
 * @remarks
 * All of them while the projects chosen are the ones the last pull read: a project may have got another key in Jira
 * since it was chosen, and its items are found by the key it had. A state that says nothing of them is of the release
 * before, which its next pull completes.
 */
function shownOf(state: CacheState, connected: TrackerRead | null): (key: string) => boolean {
  if (connected === null) return () => true;
  if (isElsewhere(state, connected.site)) return () => false;
  const { projects } = connected;
  if (projects === 'all' || (state.chosen ?? projectsText(projects)) === projectsText(projects)) return () => true;
  return (key) => projects.includes(projectKeyOf(key));
}

/** What the chart reads from the cache on disk, whether or not it can pull from Jira. */
export class CachedItems implements Omit<TaskSource, 'pull' | 'pullState'> {
  protected readonly cache: JiraCache;
  readonly #shape: TrackerShape;
  readonly #connected: TrackerRead | null;

  /** The items of this cache, from a site of this shape: those of the site and projects connected; all, for null. */
  constructor(cache: JiraCache, shape: TrackerShape = USUAL_SHAPE, connected: TrackerRead | null = null) {
    this.cache = cache;
    this.#shape = shape;
    this.#connected = connected;
  }

  /** The cached items of what is connected now, as tasks. */
  tasks(): Promise<SourcedTask[]> {
    const state = this.cache.state();
    const shape = { ...this.#shape, listed: state.statuses };
    const keys = this.cache.keys().filter(shownOf(state, this.#connected));
    return Promise.resolve(keys.map((key) => taskOf(this.cache.item(key), shape, state.projects ?? null)));
  }

  /** When the site connected was last pulled, `2026-12-03T19:40`; empty before its first pull. */
  pulledAt(): Promise<string> {
    const state = this.cache.state();
    const isOther = this.#connected !== null && isElsewhere(state, this.#connected.site);
    return Promise.resolve(isOther ? '' : (state.asOf ?? ''));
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
