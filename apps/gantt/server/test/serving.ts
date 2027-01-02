// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The local server for the HTTP tests: the fixtures' plan behind it, a reporter that keeps its reports, a client.
 */
import { oneWorkspace } from '../src/interface/requestWorkspace.ts';
import { EventEmitter } from 'node:events';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import { makeWorld } from './factories.ts';
import { makeKey } from './workspaces.ts';
import { Sealer } from '../src/infrastructure/sealing.ts';
import { CostsService } from '../src/application/costs.ts';
import { PaymentsService, type Books } from '../src/application/money.ts';
import type { Clock, ErrorReporter } from '../src/application/ports.ts';
import { PlanEventsService } from '../src/application/planEvents.ts';
import { ratesToday, type PlanRates, type RateService } from '../src/application/rates.ts';
import { PlanService } from '../src/application/refresh.ts';
import { UpdateService } from '../src/application/updates.ts';
import { JiraCache } from '../src/infrastructure/atlassian/cache.ts';
import { NoCredentials } from '../src/infrastructure/atlassian/cachedItems.ts';
import { TomlTeamFile } from '../src/infrastructure/files.ts';
import { serve } from '../src/interface/server.ts';
import { makeApp } from '../src/interface/http.ts';
import type { Services } from '../src/interface/services.ts';
import { main, type Hooked } from '../src/commands.ts';
import { LOG } from '../src/interface/log.ts';
import { keyServed, MemoryAgentKeys } from './agentKeys.ts';
import { makeEntry } from './naming.ts';
import { MemorySettings } from './memorySettings.ts';
import { makeRecords } from './memoryRecords.ts';
import { profilesOver } from './profiles.ts';
import { MemoryTasks, tasksOver } from './memoryTasks.ts';
import { MemoryProjects, namingOver } from './projects.ts';
import { ratesOver } from './rates.ts';
import { FIXTURES, loadedPayments, rawItems, type MemoryPayments } from './support.ts';
import { FakeReleases, RUNNING } from './updating.ts';
import { accessOver, CountingSecrets, StoppedMoment } from './access.ts';
import { backupOver, MemoryBackupLog, MemoryDataFiles } from './backingUp.ts';
import { invitationsIn } from './inviting.ts';
import { followedOver } from './changing.ts';
import { calendarOver } from './connecting.ts';
import { openKeptCopy, type MemoryCopy } from './copying.ts';
import { copyOver, MemoryMembers } from './memoryMembers.ts';
import { SignInService } from '../src/application/signIn.ts';
import type { CopyWorkspace } from '../src/application/workspace.ts';
import { makeSignedIn, MemoryIdentities } from './signingIn.ts';
import { TeamAccess } from '../src/application/teamAccess.ts';
import { trackerServed } from '../src/application/trackerProjects.ts';
import { trackerAccounts } from '../src/infrastructure/atlassian/sources.ts';

/** A reporter that keeps every report, as [error, context]. */
export class KeptReports implements ErrorReporter {
  readonly reports: [unknown, Readonly<Record<string, string>>][] = [];

  /** Keep the report. */
  report(error: unknown, context: Readonly<Record<string, string>>): void {
    this.reports.push([error, context]);
  }
}

/** The clock of the HTTP tests: 3 Dec 2026, 20:15. */
const CLOCK: Clock = { today: () => '2026-12-03', minute: () => '2026-12-03T20:15' };

/** A new folder for one test. */
export function folder(): string {
  return mkdtempSync(join(tmpdir(), 'vikha-http-'));
}

/** The tracker's cache under this folder, holding the fixtures' tasks as of 3 Dec 2026, 19:40. */
function filledCache(root: string): JiraCache {
  const cache = new JiraCache(join(root, 'data', 'jira'));
  for (const raw of rawItems()) cache.save(raw);
  cache.writeState({ asOf: '2026-12-03T19:40', updated: {} });
  return cache;
}

/** The official rates of the tests, for a day and as a plan is offered them. */
function officialRates(reporter: ErrorReporter): [RateService, PlanRates] {
  const official = ratesOver({ clock: CLOCK, reporter });
  return [official, ratesToday(official, CLOCK, reporter)];
}

/** The use cases over the fixtures: Jira from a cache, no credentials, payments (the fixtures' unless given) and costs in memory. */
export async function services(root: string, reporter: ErrorReporter, kept?: MemoryPayments): Promise<Services> {
  const cache = filledCache(root);
  const [records, projects] = [makeRecords(), new MemoryProjects()];
  const [payments, profiles] = [kept ?? (await loadedPayments()), profilesOver(records.profiles)];
  const { costs, decisions, timeOff, cards, notes, work } = records;
  const [team, ownTasks] = [new TomlTeamFile(`${FIXTURES}config.toml`), new MemoryTasks(work, projects)];
  const [official, rates] = officialRates(reporter);
  const own = { payments, costs, projects, decisions, timeOff, cards, profiles, work, ownTasks, rates, reporter };
  const plans = new PlanService({ tasks: new NoCredentials(cache), team, clock: CLOCK, ...own });
  const books: Books = { payments, plans, clock: CLOCK };
  const { copy: workspace } = await openKeptCopy();
  const [store, agents, settings] = [new MemoryMembers(), accessOver(), new MemorySettings()] as const;
  const members = new TeamAccess(copyOver(workspace, plans), store);
  const keys = keyServed(workspace, new MemoryAgentKeys(), members);
  const followed = { workspace, plan: plans, settings, team: members, ...agents, ...keys };
  return {
    plan: plans,
    planEvents: new PlanEventsService({ plans, copy: workspace, clock: CLOCK, settings }),
    settings,
    money: new PaymentsService(books),
    rates: official,
    costs: new CostsService(costs, { ...books, team }),
    projects: namingOver(projects, { plans, clock: CLOCK }),
    tasks: tasksOver(ownTasks, { plans, clock: CLOCK }),
    ...{ decisions, timeOff, cards, notes, work, profiles },
    updates: new UpdateService(RUNNING, new FakeReleases(), null),
    backup: backupOver(new MemoryDataFiles(), new MemoryBackupLog()),
    ...{ version: '1.4.0', build: 'abc1234', isSignUpOpen: false, namedOwner: null, reporter },
    ...{ ...keys, ...agents, signIn: null, signInSetup: null, workspace, team: members },
    invitations: invitationsIn(members, store),
    changes: followedOver(followed).changes,
    entry: makeEntry(workspace),
    names: new Sealer(makeKey()),
    moment: new StoppedMoment(),
    ...trackerServed(workspace, { accounts: trackerAccounts(), reporter }),
    calendar: calendarOver(workspace, reporter),
  };
}

/**
 * Run the body with the server over these services and a page folder holding index.html, on a free port.
 *
 * @remarks
 * The server answers 127.0.0.1, localhost and the `hosts` given.
 */
export async function running<T>(
  served: Services,
  root: string,
  body: (url: string) => Promise<T>,
  hosts: ReadonlySet<string> = new Set(),
): Promise<T> {
  const page = join(root, 'static');
  mkdirSync(page, { recursive: true });
  writeFileSync(join(page, 'index.html'), '<p>page</p>');
  const server = await serve(oneWorkspace(served), { static: page, hosts, lock: null }, 0);
  try {
    const address: AddressInfo | string | null = server.address();
    return await body(`http://127.0.0.1:${String(typeof address === 'object' && address !== null ? address.port : 0)}`);
  } finally {
    server.closeAllConnections();
    server.close();
  }
}

/** Run the body with the server over the fixtures; its reports kept by a reporter nobody reads. */
export async function server<T>(body: (url: string) => Promise<T>): Promise<T> {
  const root = folder();
  return running(await services(root, new KeptReports()), root, body);
}

/** A request: its method, its body (sent as JSON unless a Content-Type header says otherwise), its headers. */
interface Call {
  readonly method?: string;
  readonly body?: string;
  readonly headers?: Readonly<Record<string, string>>;
}

/** An answer: its status, its body and its headers (names in lower case). */
interface Answer {
  readonly status: number;
  readonly body: string;
  readonly headers: Readonly<Record<string, string>>;
}

/** The headers of a call: JSON when it has a body, then its own. */
function headersOf(call: Call): Record<string, string> {
  const json = call.body === undefined ? {} : { 'Content-Type': 'application/json' };
  const length = call.body === undefined ? {} : { 'Content-Length': String(Buffer.byteLength(call.body)) };
  return { ...json, ...length, ...call.headers };
}

/** Send one request to the server and read the whole answer. */
export function ask(url: string, call: Call = {}): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const sent = request(url, { method: call.method ?? 'GET', headers: headersOf(call) }, (answer) => {
      const chunks: Buffer[] = [];
      answer.on('data', (chunk: Buffer) => chunks.push(chunk));
      answer.on('end', () => {
        const headers = Object.fromEntries(Object.entries(answer.headers).map(([k, v]) => [k, String(v)]));
        resolve({ status: answer.statusCode ?? 0, body: Buffer.concat(chunks).toString(), headers });
      });
    });
    sent.on('error', reject);
    sent.end(call.body);
  });
}

/** The status and the JSON body of one request. */
export async function get(url: string, call: Call = {}): Promise<[number, Record<string, unknown>]> {
  const answer = await ask(url, call);
  const value: unknown = JSON.parse(answer.body === '' ? '{}' : answer.body);
  return [answer.status, typeof value === 'object' && value !== null ? Object.fromEntries(Object.entries(value)) : {}];
}

/** The parts of a plan the tests read. */
export const PLAN = z.object({
  plan: z.object({
    asOf: z.string(),
    paymentsAsOf: z.string().optional(),
    payments: z.array(z.object({ id: z.string(), received: z.array(z.unknown()) })),
    finance: z.object({ reporting: z.string() }),
    costs: z.array(z.object({ id: z.string() })).optional(),
  }),
});

/** An error answer. */
export const ERROR = z.object({ error: z.string() });

/** A process that keeps what it is told instead of ending. */
export class FakeProcess extends EventEmitter implements Hooked {
  readonly written: string[] = [];
  readonly codes: number[] = [];
  readonly stderr = { write: (text: string): number => this.written.push(text) };

  /** Keep the code. */
  exit(code: number): void {
    this.codes.push(code);
  }
}

/**
 * Run the command over the environment, stop it once it logs the port it serves on and `meanwhile` is over there, and
 * give its code and its log.
 */
export async function servedUntilStopped(
  args: readonly string[],
  env: Readonly<Record<string, string>>,
  meanwhile: (port: number) => Promise<void> = () => Promise.resolve(),
): Promise<{ readonly code: number; readonly logged: string }> {
  const lines: string[] = [];
  const serving = Promise.withResolvers<number>();
  LOG.sink = {
    write: (text: string) => {
      lines.push(text);
      const port = / on port (\d+)"/u.exec(text)?.[1];
      if (port !== undefined) serving.resolve(Number(port));
    },
  };
  const stopping = new AbortController();
  const running = main(
    [...args],
    makeWorld({ env, say: () => undefined, stop: stopping.signal, events: new FakeProcess() }),
  );
  await Promise.race([serving.promise.then(meanwhile), running]);
  stopping.abort();
  const code = await running;
  LOG.sink = process.stderr;
  return { code, logged: lines.join('') };
}

/** A kept copy with Google sign-in where Dana's session `access-5` is live: the copy, its sign-in and its team. */
export async function signedInCopy(): Promise<{ copy: CopyWorkspace; signIn: SignInService; team: TeamAccess }> {
  const identities = new MemoryIdentities();
  identities.live.set('access-5', makeSignedIn());
  const { copy, door } = await openKeptCopy();
  const signIn = new SignInService(identities, new CountingSecrets(), door);
  return { copy, signIn, team: new TeamAccess(copy, new MemoryMembers()) };
}

/** The app over the fixtures' services, on the copy's own machine, entered by name into this copy over its own team. */
export async function namedCopyApp(memory: MemoryCopy): Promise<ReturnType<typeof makeApp>> {
  const root = folder();
  const team = new TeamAccess(memory.copy, memory.members);
  const reports = new KeptReports();
  const calendar = calendarOver(memory.copy, reports);
  const over = { workspace: memory.copy, entry: makeEntry(memory.copy), team, calendar };
  return makeApp({ ...(await services(root, reports)), ...over }, { static: root, hosts: new Set() });
}
