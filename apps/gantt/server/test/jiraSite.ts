// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A Jira of several projects over a fake network, invented: Acme's website and Lumen Works's app, a task in each, asked
 * as the server asks a real one and refusing what a real one refuses.
 */
import { z } from 'zod';
import type { TrackerProjects } from '@vikha/domain';
import type { SourcedTask } from '../src/domain/tasks.ts';
import { JiraCache } from '../src/infrastructure/atlassian/cache.ts';
import { JiraApi } from '../src/infrastructure/atlassian/jira.ts';
import { JiraMirror } from '../src/infrastructure/atlassian/mirror.ts';
import type { RawHistory } from '../src/infrastructure/atlassian/raw.ts';
import { USUAL_SHAPE, type TrackerShape } from '../src/infrastructure/atlassian/shape.ts';
import type { Atlassian } from '../src/infrastructure/atlassian/site.ts';
import type { HttpAnswer, HttpRequest, Send } from '../src/infrastructure/http.ts';
import { makeEmail } from './factories.ts';
import { answer, RecordedWaits } from './http.ts';

/** The usual shape as a workspace connected before several projects has it: the usual field, where tasks carry it. */
export const FROM_BEFORE: TrackerShape = {
  ...USUAL_SHAPE,
  way: { by: 'carried', field: USUAL_SHAPE.fields.project },
};

/** The usual shape where a person said that the usual field tells every project. */
export const BY_FIELD: TrackerShape = { ...USUAL_SHAPE, way: { by: 'field', field: USUAL_SHAPE.fields.project } };

/** The usual «Project» field as Jira lists it: a single choice. */
export function makeProjectField(over: Readonly<Record<string, unknown>> = {}): Readonly<Record<string, unknown>> {
  return { id: USUAL_SHAPE.fields.project, name: 'Project', custom: true, schema: { type: 'option' }, ...over };
}

/** A project of the site. */
interface FakeProject {
  readonly id: string;
  readonly key: string;
  readonly name: string;
}

/** A task of the site: its project is the one its key begins with; nothing was done to it where no history is said. */
interface FakeTask {
  readonly key: string;
  readonly updated: string;
  readonly fields: Readonly<Record<string, unknown>>;
  readonly histories?: readonly RawHistory[];
}

/** What a search sends, as far as the fake reads it. */
const SEARCH = z.object({ jql: z.string(), fields: z.array(z.string()) });

/** The key of the task's project. */
function projectKey(task: Pick<FakeTask, 'key'>): string {
  return task.key.replace(/-\d+$/u, '');
}

/** A task last changed at `a`, its other fields as given. */
export function makeSiteTask(key: string, fields: Readonly<Record<string, unknown>> = {}, updated = 'a'): FakeTask {
  return { key, updated, fields: { summary: key, ...fields } };
}

/** Jira with Acme's website and Lumen Works's app, a task in each and no field of its own. */
export class FakeJira {
  projects: readonly FakeProject[] = [
    { id: '10001', key: 'ACME', name: 'Acme Website' },
    { id: '10002', key: 'LUM', name: 'Lumen App' },
  ];
  tasks: readonly FakeTask[] = [makeSiteTask('ACME-1'), makeSiteTask('LUM-1')];
  fields: readonly unknown[] = [];
  /** The statuses the site lists. */
  statuses: readonly unknown[] = [];
  /** The most projects of a page. */
  pageSize = 100;
  /** A field the account may not see for now; null while it sees all. */
  hidden: string | null = null;
  /** Whether a page of projects says that it is the last; else how many there are. */
  isSayingLast = true;
  /** The site's address. */
  site = 'https://acme.example';
  /** The status every request is answered with; null while the site answers. */
  refusing: number | null = null;
  /** The status a task asked for whole is answered with; null while the site answers it. */
  refusingTasks: number | null = null;
  /** The status the list of its statuses is answered with; null while the site answers it. */
  refusingStatuses: number | null = null;
  /** What each answer waits for; none waits unless a test says. */
  answering: Promise<void> = Promise.resolve();
  /** The minute it is where the tasks are pulled. */
  minute = '2026-12-03T19:40';
  readonly asked: HttpRequest[] = [];

  /** What sends to this site. */
  readonly send: Send = async (request) => {
    this.asked.push(request);
    await this.answering;
    return this.refusing === null ? this.#answer(request) : answer('no', this.refusing);
  };

  /** The account over this site. */
  fakeAccount(): Atlassian {
    const signedIn = { site: this.site, email: makeEmail('pm'), token: 'token-1' };
    return { ...signedIn, send: this.send, waiting: new RecordedWaits() };
  }

  /** The mirror of these of its projects in this cache, or in the cache of this folder. */
  mirror(folder: string | JiraCache, projects: TrackerProjects, shape: TrackerShape = USUAL_SHAPE): JiraMirror {
    const api = new JiraApi(this.fakeAccount(), projects, shape);
    const cache = typeof folder === 'string' ? new JiraCache(folder) : folder;
    return new JiraMirror(api, cache, () => this.minute);
  }

  /** The keys of the tasks fetched whole, sorted, from the request numbered `since` on. */
  fetched(since = 0): string[] {
    const paths = this.asked.slice(since).map(({ url }) => new URL(url).pathname);
    return paths.flatMap((path) => /\/issue\/([^/]+)$/u.exec(path)?.[1] ?? []).sort();
  }

  /** The searches sent, as their queries. */
  searches(): string[] {
    return this.asked.flatMap(({ body, method }) =>
      method === 'POST' ? SEARCH.parse(JSON.parse(body ?? '')).jql : [],
    );
  }

  /** The answer to a request, by its path. */
  #answer(request: HttpRequest): HttpAnswer {
    const url = new URL(request.url);
    if (url.pathname === '/rest/api/3/myself') return answer({ accountId: 'pm-1', displayName: 'Pat Lee' });
    if (url.pathname === '/rest/api/3/field') return answer(this.fields);
    if (url.pathname === '/rest/api/3/status') return this.#listed();
    if (url.pathname === '/rest/api/3/project/search') return this.#projectPage(url.searchParams);
    return request.method === 'POST' ? this.#found(request.body ?? '') : this.#task(url);
  }

  /** The statuses of the site, or the refusal of their list. */
  #listed(): HttpAnswer {
    return this.refusingStatuses === null ? answer(this.statuses) : answer('no', this.refusingStatuses);
  }

  /** A page of the projects with the keys asked, or of all; 404 when there are none. */
  #projectPage(query: URLSearchParams): HttpAnswer {
    const keys = query.getAll('keys');
    if (keys.length > 50) return answer('at most 50 keys', 400);
    const found = this.projects.filter(({ key }) => keys.length === 0 || keys.includes(key));
    if (found.length === 0) return answer('No project matched', 404);
    const startAt = Number(query.get('startAt') ?? 0);
    const values = found.slice(startAt, startAt + this.pageSize);
    const isLast = this.isSayingLast ? startAt + values.length >= found.length : undefined;
    return answer({ values, startAt, total: this.isSayingLast ? undefined : found.length, isLast });
  }

  /** The fields asked of a task, its own project among them. */
  #asked(task: FakeTask, names: readonly string[]): Record<string, unknown> {
    const project = this.projects.find(({ key }) => key === projectKey(task));
    const all = Object.entries({ ...task.fields, updated: task.updated, project });
    return Object.fromEntries(all.filter(([name]) => names.includes(name) && name !== this.hidden));
  }

  /** The tasks of the projects a search names; 400 when it names one the site does not have. */
  #found(body: string): HttpAnswer {
    const { jql, fields } = SEARCH.parse(JSON.parse(body));
    const keys = [...jql.matchAll(/"([^"]+)"/gu)].map(([, key]) => key);
    if (keys.some((key) => !this.projects.some((one) => one.key === key))) return answer('no such project', 400);
    const issues = this.tasks
      .filter((task) => keys.includes(projectKey(task)))
      .map((task) => ({ key: task.key, fields: this.#asked(task, fields) }));
    return answer({ issues, isLast: true });
  }

  /** The task a path names, with the fields asked; 404 for one the site does not have. */
  #task(url: URL): HttpAnswer {
    if (this.refusingTasks !== null) return answer('no', this.refusingTasks);
    const task = this.tasks.find(({ key }) => url.pathname.endsWith(`/issue/${key}`));
    if (task === undefined) return answer('No such issue', 404);
    const fields = this.#asked(task, (url.searchParams.get('fields') ?? '').split(','));
    return answer({ key: task.key, fields, changelog: { histories: task.histories ?? [] } });
  }
}

/** What answers for one project, `AC`, and no field or status of the site's own before `send`, which answers the rest. */
export function withOneProject(send: Send): Send {
  return (request) => {
    const { pathname } = new URL(request.url);
    if (pathname.endsWith('/project/search')) {
      return Promise.resolve(answer({ values: [{ id: '1', key: 'AC', name: 'Acme' }], isLast: true }));
    }
    return /\/rest\/api\/3\/(?:field|status)$/u.test(pathname) ? Promise.resolve(answer([])) : send(request);
  };
}

/** The account over a site of one project, `AC`, that `send` answers the rest of. */
export function makeOneProjectAccount(send: Send): Atlassian {
  const signedIn = { site: 'https://x', email: makeEmail('me'), token: 'token' };
  return { ...signedIn, send: withOneProject(send), waiting: new RecordedWaits() };
}

/** What a site with one project, `AC`, no task and no field or status of its own answers at this address, as text. */
export function bareAnswer(url: string): string {
  if (url.endsWith('/field') || url.endsWith('/status')) return '[]';
  return JSON.stringify({ values: [{ id: '1', key: 'AC', name: 'Acme' }], issues: [], isLast: true });
}

/** The usual field's value: the option of Acme's shop. */
export const SHOP = { customfield_10044: { id: '7', value: 'Acme Shop' } };

/** The projects a task names by Jira's own: Acme's website, then Lumen Works's app. */
export const OWN: readonly (readonly [string, string, object])[] = [
  ['ACME-1', 'Acme Website', { id: 'https://acme.example project 10001', readAs: 'Acme Website', key: 'ACME' }],
  ['LUM-1', 'Lumen App', { id: 'https://acme.example project 10002', readAs: 'Lumen App', key: 'LUM' }],
];

/** Acme's task where the usual field tells its project: Acme's shop. */
export const IN_SHOP = ['ACME-1', 'Acme Shop', { id: 'https://acme.example 7', readAs: 'Acme Shop' }];

/** Acme's tasks, this many, the first ones carrying an option of the usual field. */
export function acmeTasks(count: number, carrying: number): FakeTask[] {
  return Array.from({ length: count }, (_one, index) =>
    makeSiteTask(`ACME-${String(index + 1)}`, index < carrying ? SHOP : {}),
  );
}

/** The state the release before several projects left in this cache, having read tasks with these keys. */
export function leaveFromBefore(folder: string, keys: readonly string[], site = 'https://acme.example'): void {
  const updated = Object.fromEntries(keys.map((key) => [key, 'a']));
  new JiraCache(folder).writeState({ updated, projects: { site, names: {} } });
}

/** Each Jira project told apart: Acme's by the field its task carries, Lumen Works's app, whose task does not, by itself. */
export const EACH = [IN_SHOP, OWN[1]];

/** The key, the project and its source as the tasks name them. */
export function named(tasks: readonly SourcedTask[]): unknown[] {
  return tasks.map(({ item, project, origin }) => [item.key, project, origin]);
}

/** A Jira whose first task carries an option of the usual field, which the site lists so. */
export function siteWith(field: Readonly<Record<string, unknown>>): FakeJira {
  const jira = new FakeJira();
  jira.tasks = [makeSiteTask('ACME-1', SHOP), makeSiteTask('LUM-1')];
  jira.fields = [field];
  return jira;
}

/** The key, the project and its source the tasks name after one more pull. */
export async function pulled(mirror: JiraMirror): Promise<unknown[]> {
  await mirror.pull();
  return named(await mirror.tasks());
}
