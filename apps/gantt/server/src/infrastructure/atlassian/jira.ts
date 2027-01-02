// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Jira Cloud REST v3, read only: the tasks of the workspace's projects.
 */
import type { z } from 'zod';
import type { TrackerProjects } from '@vikha/domain';
import type { TrackerRead } from '../../domain/trackerRead.ts';
import { nonZero } from '../../domain/values.ts';
import { CHANGELOG_PAGE, ITEM, parsed, SEARCH_PAGE, WORKLOG_PAGE } from '../parse.ts';
import { missingOf, projectsOn } from './accounts.ts';
import { NoProjectError } from './failure.ts';
import { choiceIn, optionIn, type RawHistory, type RawItem, type RawWorklog } from './raw.ts';
import { askedOn, projectKeyOf, statusesOn, type Carried, type Reading } from './reading.ts';
import { USUAL_SHAPE, type TrackerShape } from './shape.ts';
import {
  boundedRead,
  EndlessListError,
  everyPage,
  LIST_PAGES,
  readText,
  type Atlassian,
  type Page,
  type ReadSite,
} from './site.ts';
import type { SiteProjects } from './tasks.ts';

/** A list of an item Jira answers in pages: its path's last part, the page's size and shape, and how a page is read. */
interface Paging<Answer, Row> {
  readonly name: string;
  readonly size: number;
  readonly schema: z.ZodType<Answer>;
  readonly view: (page: Answer) => Page<Row>;
}

/** One item read: its key, and the way every answer of it is read. */
interface ItemRead {
  readonly key: string;
  readonly read: ReadSite;
}

/** What one search reads: the projects, the fields asked, and the way every page of it is read. */
interface Search extends Pick<Reading, 'projects' | 'telling'> {
  readonly read: ReadSite;
}

/** The item's change history, 100 entries a page. */
const CHANGELOG: Paging<z.infer<typeof CHANGELOG_PAGE>, RawHistory> = {
  name: 'changelog',
  size: 100,
  schema: CHANGELOG_PAGE,
  view: ({ values = [], isLast, total = 0 }) => ({ rows: values, last: (held) => isLast ?? held >= total }),
};

/** The item's worklogs, oldest first, 1000 a page. */
const WORKLOGS: Paging<z.infer<typeof WORKLOG_PAGE>, RawWorklog> = {
  name: 'worklog',
  size: 1000,
  schema: WORKLOG_PAGE,
  view: ({ worklogs = [], total = 0 }) => ({ rows: worklogs, last: (held) => held >= total }),
};

/** What the search tells of every item: key to «updated» stamp, and what the fields that may tell a project name. */
interface SiteIndex extends Carried {
  readonly stamps: Map<string, string>;
  readonly names: Map<string, string>;
  readonly fields: Map<string, ReadonlySet<string>[]>;
}

/** The token of the page after this one; null after the last. */
function nextOf({ isLast, nextPageToken = '' }: z.infer<typeof SEARCH_PAGE>): string | null {
  return isLast === true || nextPageToken === '' ? null : nextPageToken;
}

/** One page of the search into `found`; the token of the next page, or null after the last. */
async function searchPage(
  token: string | null,
  { projects, telling, read }: Search,
  found: SiteIndex,
): Promise<string | null> {
  const keys = projects.map(({ key }) => `"${key}"`).join(', ');
  const search = { jql: `project in (${keys}) ORDER BY key ASC`, maxResults: 500, fields: ['updated', ...telling] };
  const post = token === null ? search : { ...search, nextPageToken: token };
  const page = parsed(SEARCH_PAGE, await read({ path: '/rest/api/3/search/jql', post }));
  for (const { key, fields } of page.issues ?? []) {
    found.stamps.set(key, fields.updated ?? '');
    const tasks = found.fields.get(projectKeyOf(key)) ?? [];
    found.fields.set(projectKeyOf(key), tasks);
    tasks.push(new Set(telling.filter((one) => optionIn(fields[one]) !== null)));
    for (const choice of telling.flatMap((one) => choiceIn(fields[one]) ?? [])) found.names.set(choice.id, choice.name);
  }
  return nextOf(page);
}

/** Every row of one of the item's lists Jira answers in pages, page by page. */
function pagedOf<Answer, Row>({ key, read }: ItemRead, list: Paging<Answer, Row>): Promise<Row[]> {
  const path = `/rest/api/3/issue/${key}/${list.name}`;
  return everyPage(async (startAt) => {
    const params = { startAt, maxResults: list.size };
    return list.view(parsed(list.schema, await read({ path, params })));
  });
}

/** The item's change history: as answered when whole, else read page by page. */
async function historiesOf(raw: RawItem, read: ReadSite): Promise<RawHistory[]> {
  const histories = raw.changelog?.histories ?? [];
  return (raw.changelog?.total ?? 0) <= histories.length ? histories : pagedOf({ key: raw.key, read }, CHANGELOG);
}

/** The items of the projects chosen, read only. */
export class JiraApi {
  readonly #account: Atlassian;
  readonly #projects: TrackerProjects;
  readonly #read: ReadSite;
  /** The site's fields and status names. */
  readonly shape: TrackerShape;

  /** These projects, read with this account, on a site of this shape. */
  constructor(account: Atlassian, projects: TrackerProjects, shape: TrackerShape = USUAL_SHAPE) {
    this.#account = account;
    this.#projects = projects;
    this.#read = (read) => readText(account, read);
    this.shape = shape;
  }

  /** The site's address. */
  get site(): string {
    return this.#account.site;
  }

  /** The site and the projects chosen on it. */
  get connected(): TrackerRead {
    return { site: this.site, projects: this.#projects };
  }

  /**
   * What this pull reads: the chosen projects found now, those not found, the fields asked, those that told the projects
   * of this site before among them, and the statuses the site lists.
   *
   * @throws NoProjectError when none is found: Jira searches no tasks of none.
   */
  async reading(before: SiteProjects | null = null): Promise<Reading> {
    const projects = await projectsOn(this.#read, this.#projects);
    if (projects.length === 0) throw new NoProjectError();
    const asked = await askedOn(this.#read, this.shape, before);
    const statuses = await statusesOn(this.#read);
    return { projects, missing: missingOf(this.#projects, projects), ...asked, statuses };
  }

  /**
   * Every item of the projects found: its stamp, and what the fields that may tell its project name now.
   *
   * @throws EndlessListError when the site names a next page past the most read of a search.
   */
  async index({ projects, telling }: Pick<Reading, 'projects' | 'telling'>): Promise<SiteIndex> {
    const found: SiteIndex = { stamps: new Map(), names: new Map(), fields: new Map() };
    const search = { projects, telling, read: boundedRead(this.#read) };
    let token: string | null = null;
    for (let pages = 1; pages <= LIST_PAGES; pages += 1) {
      token = await searchPage(token, search, found);
      if (token === null) return found;
    }
    throw new EndlessListError();
  }

  /** The item with these fields, its whole change history and its worklogs; nothing more is asked once the signal is given. */
  async item(key: string, asked: readonly string[], signal?: AbortSignal): Promise<RawItem> {
    const params = { fields: asked.join(','), expand: 'changelog' };
    const read = boundedRead((part) => readText(this.#account, part, signal));
    const raw = parsed(ITEM, await read({ path: `/rest/api/3/issue/${key}`, params }));
    const fields = raw.fields ?? {};
    return {
      key: raw.key,
      fields,
      changelog: { histories: await historiesOf(raw, read) },
      worklogs: nonZero(fields.timespent) === null ? [] : await pagedOf({ key, read }, WORKLOGS),
    };
  }
}
