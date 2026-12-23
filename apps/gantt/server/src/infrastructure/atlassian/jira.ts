// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Jira Cloud REST v3, read only, and the chart's mirror of the workspace's project.
 *
 * @remarks
 * Every item whose «updated» stamp changed since the last pull is fetched again with its whole change history and
 * its worklogs, and kept in the cache folder one file per item, so a pull after the first takes a few seconds.
 */
import type { z } from 'zod';
import type { PullState, TaskSource } from '../../application/ports.ts';
import { nonZero } from '../../domain/values.ts';
import { CHANGELOG_PAGE, ITEM, parsed, SEARCH_PAGE, WORKLOG_PAGE } from '../parse.ts';
import { CachedItems, type JiraCache } from './cache.ts';
import { failureOf } from './failure.ts';
import { trackerFields } from './issues.ts';
import { USUAL_SHAPE, type TrackerShape } from './shape.ts';
import { choiceIn, type RawHistory, type RawItem, type RawWorklog } from './raw.ts';
import { readText, type Atlassian } from './site.ts';
import type { SiteProjects } from './tasks.ts';

/** Items fetched at once. */
const WORKERS = 6;

/** 2: items carry their worklogs; 3: users carry accountType (app accounts are not people). */
const CACHE_SCHEMA = 3;

/** Run the work on every key, this many at a time. */
async function eachOf(keys: readonly string[], workers: number, work: (key: string) => Promise<void>): Promise<void> {
  let next = 0;
  const worker = async (): Promise<void> => {
    for (let key = keys[next++]; key !== undefined; key = keys[next++]) await work(key);
  };
  await Promise.all(Array.from({ length: Math.min(workers, keys.length) }, worker));
}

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

/** One page of a list Jira answers in pages: its rows, and whether it is the last, given how many are held. */
interface Page<Row> {
  readonly rows: readonly Row[];
  readonly last: (held: number) => boolean;
}

/** Every row of a list read page by page from the row it starts at, until the last or an empty page. */
async function everyPage<Row>(read: (startAt: number) => Promise<Page<Row>>): Promise<Row[]> {
  const rows: Row[] = [];
  for (;;) {
    const page = await read(rows.length);
    rows.push(...page.rows);
    if (page.rows.length === 0 || page.last(rows.length)) return rows;
  }
}

/** What the search tells of every item: key to «updated» stamp, and the names now of the options that name a project. */
interface SiteIndex {
  readonly stamps: Map<string, string>;
  readonly names: Map<string, string>;
}

/** The project's items, read only. */
export class JiraApi {
  readonly #account: Atlassian;
  readonly #project: string;
  /** The site's fields and status names. */
  readonly shape: TrackerShape;

  /** The project with this key, read with this account, on a site of this shape. */
  constructor(account: Atlassian, project: string, shape: TrackerShape = USUAL_SHAPE) {
    this.#account = account;
    this.#project = project;
    this.shape = shape;
  }

  /** The site with its projects' names, kept for the items read before a rename. */
  siteWith(names: ReadonlyMap<string, string>): SiteProjects {
    return { site: this.#account.site, names: Object.fromEntries(names) };
  }

  /** Every item of the project: its stamp, and the project it names as that is called now. */
  async index(): Promise<SiteIndex> {
    const found: SiteIndex = { stamps: new Map(), names: new Map() };
    let token: string | null = null;
    do token = await this.#searchPage(token, found);
    while (token !== null);
    return found;
  }

  /** One page of the search into `found`; the token of the next page, or null after the last. */
  async #searchPage(token: string | null, found: SiteIndex): Promise<string | null> {
    const search = {
      jql: `project = ${this.#project} ORDER BY key ASC`,
      maxResults: 500,
      fields: ['updated', this.shape.fields.project],
      ...(token === null ? {} : { nextPageToken: token }),
    };
    const text = await readText(this.#account, { path: '/rest/api/3/search/jql', post: search });
    const page = parsed(SEARCH_PAGE, text);
    for (const { key, fields } of page.issues ?? []) {
      found.stamps.set(key, fields.updated ?? '');
      this.#nameProject(fields, found);
    }
    const next = page.nextPageToken ?? '';
    return page.isLast === true || next === '' ? null : next;
  }

  /** Keep the name now of the option that names the item's project, when it has one. */
  #nameProject(fields: Readonly<Record<string, unknown>>, { names }: SiteIndex): void {
    const choice = choiceIn(fields[this.shape.fields.project]);
    if (choice !== null) names.set(choice.id, choice.name);
  }

  /** The item with the fields the chart reads, its whole change history and its worklogs. */
  async item(key: string): Promise<RawItem> {
    const params = { fields: trackerFields(this.shape).join(','), expand: 'changelog' };
    const raw = parsed(ITEM, await readText(this.#account, { path: `/rest/api/3/issue/${key}`, params }));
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
      return view(parsed(list.schema, await readText(this.#account, { path, params })));
    });
  }
}

/** The chart's copy of the Jira project: the API, the cache on disk, and the minute of each pull. */
export class JiraMirror extends CachedItems implements TaskSource {
  readonly #api: JiraApi;
  readonly #minute: () => string;

  /** The mirror of this API in this cache; `minute` is now in the team's time zone. */
  constructor(api: JiraApi, cache: JiraCache, minute: () => string) {
    super(cache, api.shape);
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

  /** Why the last pull failed, as the cache keeps it. */
  pullState(): Promise<PullState | null> {
    return Promise.resolve({ failure: this.cache.state().failure ?? null });
  }

  /** Fetch what changed since the last pull, forget what was removed, and say so on stderr. */
  async #fetch(): Promise<void> {
    const { stamps: index, names } = await this.#api.index();
    const state = this.cache.state();
    const fields = trackerFields(this.#api.shape).join(',');
    const known = state.schema === CACHE_SCHEMA && state.fields === fields ? (state.updated ?? {}) : {};
    const changed = [...index].filter(([key, stamp]) => known[key] !== stamp).map(([key]) => key);
    await eachOf(changed, WORKERS, async (key) => {
      this.cache.save(await this.#api.item(key));
    });
    const removed = Object.keys(known).filter((key) => !index.has(key));
    for (const key of removed) this.cache.drop(key);
    this.cache.writeState({
      asOf: this.#minute(),
      updated: Object.fromEntries(index),
      fetched: changed.length,
      removed: removed.length,
      schema: CACHE_SCHEMA,
      fields,
      projects: this.#api.siteWith(names),
    });
    process.stderr.write(
      `Jira pulled: ${String(index.size)} items, ${String(changed.length)} fetched, ${String(removed.length)} removed\n`,
    );
  }
}
