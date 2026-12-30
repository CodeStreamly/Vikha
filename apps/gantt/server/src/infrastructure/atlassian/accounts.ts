// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The projects of a Jira site its account may see, those chosen or every one, and whose account a key of the site opens.
 *
 * @remarks
 * The projects are read before the tasks at each pull, since Jira refuses a whole search that names one project it does
 * not know, or no longer shows this account.
 */
import type { TrackerProjects, TrackerSeen } from '@vikha/domain';
import type { z } from 'zod';
import type { TrackerAccounts, TrackerListing } from '../../application/trackerPorts.ts';
import { byText } from '../../domain/days.ts';
import type { TrackerProjectFound } from '../../domain/pickedProjects.ts';
import { RefusedError } from '../../domain/recording.ts';
import { checkFailureWords, type TrackerSignIn } from '../../domain/trackerCheck.ts';
import { HttpStatusError, type Send } from '../http.ts';
import { ACCOUNT, parsed, PROJECTS_PAGE } from '../parse.ts';
import { failureOf } from './failure.ts';
import { everyPage, readOnce, type Page, type ReadSite } from './site.ts';
import { ownProjectId } from './tasks.ts';

/** A project of the site: the id it keeps when it is renamed or given another key, its key and its name now. */
export interface SiteProject {
  readonly id: string;
  readonly key: string;
  readonly name: string;
}

/** The most keys Jira takes in one ask. */
const KEYS_AT_ONCE = 50;

/** The most projects Jira answers in a page. */
const PAGE_SIZE = 100;

/** The most pages of projects read of a site. */
const MOST_PAGES = 50;

/** How long a check of an account may take in all, in milliseconds. */
const CHECK_LIMIT = 60_000;

/** What Jira answers of the projects from `startAt`, those with these keys or of every one; a 404 is a page of none. */
async function answeredFrom(
  read: ReadSite,
  keys: readonly string[],
  startAt: number,
): Promise<z.infer<typeof PROJECTS_PAGE>> {
  const params = { startAt, maxResults: PAGE_SIZE, keys };
  try {
    return parsed(PROJECTS_PAGE, await read({ path: '/rest/api/3/project/search', params }));
  } catch (error: unknown) {
    if (error instanceof HttpStatusError && error.status === 404) return {};
    throw error;
  }
}

/** A page of the projects from `startAt`, those with these keys or of every one. */
async function pageOf(read: ReadSite, keys: readonly string[], startAt: number): Promise<Page<SiteProject>> {
  const { values = [], isLast, total } = await answeredFrom(read, keys, startAt);
  return { rows: values, last: (held) => isLast ?? held === total };
}

/**
 * The projects chosen that the account may see, in Jira's order; every one it may see for `all`.
 *
 * @throws EndlessListError when the site has more pages of them than are read.
 */
export async function projectsOn(read: ReadSite, chosen: TrackerProjects): Promise<SiteProject[]> {
  const found = (keys: readonly string[]): Promise<SiteProject[]> =>
    everyPage((startAt) => pageOf(read, keys, startAt), MOST_PAGES);
  if (chosen === 'all') return found([]);
  const projects: SiteProject[] = [];
  for (let from = 0; from < chosen.length; from += KEYS_AT_ONCE) {
    projects.push(...(await found(chosen.slice(from, from + KEYS_AT_ONCE))));
  }
  return projects;
}

/** The keys chosen that name none of the projects found. */
export function missingOf(chosen: TrackerProjects, found: readonly SiteProject[]): string[] {
  if (chosen === 'all') return [];
  const keys = new Set(found.map(({ key }) => key));
  return chosen.filter((key) => !keys.has(key));
}

/** Never answers; fails as a request given up on once the signal is given. */
function givenUp(signal: AbortSignal): Promise<never> {
  return new Promise((_answer, reject) => {
    signal.addEventListener('abort', () => {
      reject(Object.assign(new Error('The check took too long'), { name: 'TimeoutError' }));
    });
  });
}

/** The site's project as Vikha picks one: with the id its tasks name it by. */
function foundOn({ site }: TrackerSignIn, { id, key, name }: SiteProject): TrackerProjectFound {
  return { key, name, source: ownProjectId(site, id) };
}

/** The accounts of Jira sites. */
export class JiraAccounts implements TrackerAccounts {
  readonly #send: Send;
  readonly #limit: number;

  /** The accounts reached by this sender, each check ended after `limit` milliseconds. */
  constructor(send: Send, limit = CHECK_LIMIT) {
    this.#send = send;
    this.#limit = limit;
  }

  /** The account's name, its email where it has none, and the live projects it may see. */
  async seenBy(signIn: TrackerSignIn): Promise<TrackerSeen> {
    const { who, projects } = await this.listed(signIn);
    return { who, projects: projects.map(({ key, name }) => ({ key, name })) };
  }

  /** The same, each project with its id as a source: the one its tasks will name it by. */
  listed(signIn: TrackerSignIn): Promise<TrackerListing> {
    return this.#inTime(signIn, async (read) => {
      const { displayName } = parsed(ACCOUNT, await read({ path: '/rest/api/3/myself' }));
      const projects = (await projectsOn(read, 'all')).map((one) => foundOn(signIn, one));
      return { who: displayName ?? signIn.email, projects: projects.sort((a, b) => byText(a.name, b.name)) };
    });
  }

  /** The live project with this key, asked for by it alone. */
  found(signIn: TrackerSignIn, key: string): Promise<TrackerProjectFound | null> {
    return this.#inTime(signIn, async (read) => {
      const project = (await projectsOn(read, [key])).find((one) => one.key === key);
      return project === undefined ? null : foundOn(signIn, project);
    });
  }

  /** What this makes of the site, in the time a check has; nothing more is asked once that is over. */
  async #inTime<T>(signIn: TrackerSignIn, ask: (read: ReadSite) => Promise<T>): Promise<T> {
    const signal = AbortSignal.timeout(this.#limit);
    const read: ReadSite = (one) => {
      signal.throwIfAborted();
      return readOnce({ ...signIn, send: this.#send }, one);
    };
    try {
      return await Promise.race([ask(read), givenUp(signal)]);
    } catch (error: unknown) {
      throw new RefusedError(checkFailureWords(failureOf(error)), { cause: error });
    }
  }
}
