// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Jira Cloud REST v3, read only: the tasks of the workspace's projects.
 */
import type { z } from 'zod';
import type { TrackerProjects } from '@vikha/domain';
import { nonZero } from '../../domain/values.ts';
import { CHANGELOG_PAGE, ITEM, parsed, SEARCH_PAGE, WORKLOG_PAGE } from '../parse.ts';
import { missingOf, projectsOn } from './accounts.ts';
import { NoProjectError } from './failure.ts';
import { choiceIn, optionIn, type RawHistory, type RawItem, type RawWorklog } from './raw.ts';
import { askedOn, projectKeyOf, type Carried, type Reading } from './reading.ts';
import { USUAL_SHAPE, type TrackerShape } from './shape.ts';
import { everyPage, readText, type Atlassian, type Page, type ReadSite } from './site.ts';
import type { SiteProjects } from './tasks.ts';

/** A list of an item Jira answers in pages: its path's last part, the page's size and the page's shape. */
interface Paging<Answer> {
  readonly name: string;
  readonly size: number;
  readonly schema: z.ZodType<Answer>;
}

/** The item's change history, 100 entries a page. */
const CHANGELOG = { name: 'changelog', size: 100, schema: CHANGELOG_PAGE };

/** The item's worklogs, 1000 a page. */
const WORKLOGS = { name: 'worklog', size: 1000, schema: WORKLOG_PAGE };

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

  /**
   * What this pull reads: the chosen projects found now, those not found, and the fields asked, those that told the
   * projects of this site before among them.
   *
   * @throws NoProjectError when none is found: Jira searches no tasks of none.
   */
  async reading(before: SiteProjects | null = null): Promise<Reading> {
    const projects = await projectsOn(this.#read, this.#projects);
    if (projects.length === 0) throw new NoProjectError();
    const asked = await askedOn(this.#read, this.shape, before);
    return { projects, missing: missingOf(this.#projects, projects), ...asked };
  }

  /** Every item of the projects found: its stamp, and what the fields that may tell its project name now. */
  async index(reading: Pick<Reading, 'projects' | 'telling'>): Promise<SiteIndex> {
    const found: SiteIndex = { stamps: new Map(), names: new Map(), fields: new Map() };
    let token: string | null = null;
    do token = await this.#searchPage(token, reading, found);
    while (token !== null);
    return found;
  }

  /** One page of the search into `found`; the token of the next page, or null after the last. */
  async #searchPage(
    token: string | null,
    { projects, telling }: Pick<Reading, 'projects' | 'telling'>,
    found: SiteIndex,
  ): Promise<string | null> {
    const keys = projects.map(({ key }) => `"${key}"`).join(', ');
    const search = { jql: `project in (${keys}) ORDER BY key ASC`, maxResults: 500, fields: ['updated', ...telling] };
    const post = token === null ? search : { ...search, nextPageToken: token };
    const page = parsed(SEARCH_PAGE, await this.#read({ path: '/rest/api/3/search/jql', post }));
    for (const { key, fields } of page.issues ?? []) {
      found.stamps.set(key, fields.updated ?? '');
      const tasks = found.fields.get(projectKeyOf(key)) ?? [];
      found.fields.set(projectKeyOf(key), tasks);
      tasks.push(new Set(telling.filter((one) => optionIn(fields[one]) !== null)));
      for (const choice of telling.flatMap((one) => choiceIn(fields[one]) ?? []))
        found.names.set(choice.id, choice.name);
    }
    return nextOf(page);
  }

  /** The item with these fields, its whole change history and its worklogs. */
  async item(key: string, asked: readonly string[]): Promise<RawItem> {
    const params = { fields: asked.join(','), expand: 'changelog' };
    const raw = parsed(ITEM, await this.#read({ path: `/rest/api/3/issue/${key}`, params }));
    const fields = raw.fields ?? {};
    return {
      key: raw.key,
      fields,
      changelog: { histories: await this.#histories(raw) },
      worklogs: nonZero(fields.timespent) === null ? [] : await this.#worklogs(key),
    };
  }

  /** The item's change history: as answered when whole, else read page by page. */
  async #histories(raw: RawItem): Promise<RawHistory[]> {
    const histories = raw.changelog?.histories ?? [];
    return (raw.changelog?.total ?? 0) <= histories.length ? histories : this.#changelog(raw.key);
  }

  /** Every entry of the item's change history, page by page. */
  #changelog(key: string): Promise<RawHistory[]> {
    return this.#paged(key, CHANGELOG, (page) => ({
      rows: page.values ?? [],
      last: (held) => page.isLast ?? held >= (page.total ?? 0),
    }));
  }

  /** Every worklog of the item, oldest first, page by page; stops at the total or an empty page. */
  #worklogs(key: string): Promise<RawWorklog[]> {
    return this.#paged(key, WORKLOGS, (page) => ({
      rows: page.worklogs ?? [],
      last: (held) => held >= (page.total ?? 0),
    }));
  }

  /** Every row of one of the item's lists Jira answers in pages, each page read as `view` says. */
  #paged<Answer, Row>(key: string, list: Paging<Answer>, view: (page: Answer) => Page<Row>): Promise<Row[]> {
    const path = `/rest/api/3/issue/${key}/${list.name}`;
    return everyPage(async (startAt) => {
      const params = { startAt, maxResults: list.size };
      return view(parsed(list.schema, await this.#read({ path, params })));
    });
  }
}
