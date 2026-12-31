// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** A server that serves a workspace of a fake Jira, as far as its tasks go: its folder, and the copy every one shares. */
import type { TrackerProjects } from '@vikha/domain';
import { JiraCache } from '../src/infrastructure/atlassian/cache.ts';
import { LastingTasks } from '../src/infrastructure/atlassian/lasting.ts';
import { FolderLine } from '../src/infrastructure/folderLine.ts';
import { StoppedMoment } from './access.ts';
import type { FakeJira } from './jiraSite.ts';
import type { MemoryTaskCopies } from './memoryTaskCopies.ts';
import { folder, KeptReports } from './serving.ts';

/** What a server has of its own, each a new one unless said. */
interface Machine {
  readonly root: string;
  readonly line: FolderLine;
  readonly reporter: KeptReports;
  readonly projects: TrackerProjects;
}

/** The tasks of the site as a server has them: its own folder, over the site and the copy every server shares. */
export function machine(jira: FakeJira, copies: MemoryTaskCopies, own: Partial<Machine> = {}): LastingTasks {
  const { root = folder(), line = new FolderLine(new StoppedMoment()), reporter = new KeptReports() } = own;
  const projects = own.projects ?? ['ACME', 'LUM'];
  const cache = new JiraCache(root);
  const readFor = { site: jira.fakeAccount().site, projects };
  return new LastingTasks(jira.mirror(cache, projects), { folder: cache, copies, line, reporter, readFor });
}

/** The key and the title of each task the source has. */
export async function titles(source: Pick<LastingTasks, 'tasks'>): Promise<string[]> {
  return (await source.tasks()).map(({ item }) => `${item.key} ${item.title}`);
}
