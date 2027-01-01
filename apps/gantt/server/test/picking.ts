// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A workspace that picks projects of its tracker's: Acme's in memory, reading `ACME`, over a fake Jira with Acme's
 * website and Lumen Works's app.
 */
import { setImmediate } from 'node:timers/promises';
import type { WorkspaceMember } from '@vikha/domain';
import { TrackerProjectsService } from '../src/application/trackerProjects.ts';
import type { KnownProject } from '../src/domain/projects.ts';
import type { Fixed } from '../src/domain/settingsRunning.ts';
import type { WorkspaceDraft } from '../src/domain/workspace.ts';
import { JiraAccounts } from '../src/infrastructure/atlassian/accounts.ts';
import { posted, read, toCopy } from './authorizing.ts';
import { openKeptCopy, type MemoryCopy } from './copying.ts';
import { danasClient, fromDana, type DanasClient } from './grantPeople.ts';
import { FakeJira } from './jiraSite.ts';
import { makeAdding } from './ownProjects.ts';
import { KeptReports } from './serving.ts';

/** What a test sets of the workspace: what is kept of it, what the environment sets, its projects, the time to answer. */
interface PickedFrom {
  readonly draft?: Partial<WorkspaceDraft>;
  readonly fixed?: Fixed;
  readonly known?: readonly KnownProject[];
  readonly limit?: number;
}

/** The workspace, its tracker, where failures are told, and the service that picks. */
export interface Picking {
  readonly memory: MemoryCopy;
  readonly jira: FakeJira;
  readonly reports: KeptReports;
  readonly service: TrackerProjectsService;
}

/** The workspace that picks, any of it set. */
export async function makePicking({ draft = {}, fixed = {}, known = [], limit }: PickedFrom = {}): Promise<Picking> {
  const [memory, jira, reports] = [await openKeptCopy(draft, fixed), new FakeJira(), new KeptReports()];
  const { projects } = memory;
  projects.known = known;
  projects.reads = {
    chosen: () => memory.store.kept?.settings.tracker.projects ?? [],
    add: (key, entry) => memory.store.readToo(key, entry),
  };
  const accounts = new JiraAccounts(jira.send, limit);
  return {
    memory,
    jira,
    reports,
    service: new TrackerProjectsService({ copy: memory.copy, accounts, reporter: reports }),
  };
}

/** Dana's client over this workspace, Dana kept so: a manager unless given. */
export function pickerOf(
  { service, memory }: Picking,
  dana: Partial<WorkspaceMember> = { role: 'manager' },
): Promise<DanasClient> {
  const { plans: plan, projects } = memory.copy.parts();
  return danasClient('propose', { dana, swapped: { trackerProjects: service, plan, projects } });
}

/** What Dana is told of the tracker's projects. */
export async function listedTo(dana: DanasClient): Promise<[number, unknown]> {
  return read(await dana.fetch(fromDana(toCopy('/api/tracker/projects'))));
}

/** The project of the tracker with this key as the page sends it, nothing typed; any of it given otherwise. */
export function makePickBody(key = 'LUM', over: Readonly<Record<string, unknown>> = {}): Record<string, unknown> {
  return { project: { name: '', code: null, formerNames: [], tracker: { key }, ...over }, change: makeAdding() };
}

/** The answer to Dana picking with this body: Lumen Works's app unless given. */
export async function pickedBy(dana: DanasClient, body = makePickBody()): Promise<[number, unknown]> {
  const answered = await read(await dana.fetch(fromDana(posted('/api/projects', body))));
  await setImmediate();
  return answered;
}

/** Each answer of this tracker comes once `meanwhile` is done, which starts when the tracker is asked. */
export function answeringAfter(jira: FakeJira, meanwhile: () => Promise<void>): void {
  Object.defineProperty(jira, 'answering', { get: meanwhile });
}
