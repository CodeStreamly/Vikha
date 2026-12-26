// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The invented studio's projects kept in Vikha alone, made when the demo was, through the use case the page calls. */
import { DEMO_ASKER } from './demoSources.ts';
import type { Clock, DemoContent } from './ports.ts';
import type { ProjectsService } from './projectChanges.ts';

/** What the projects are made through, and the clock that says the day. */
interface MakingSources {
  readonly projects: Pick<ProjectsService, 'add'>;
  readonly clock: Clock;
}

/** Make the demo's own projects as the PM, for this reason. */
export async function projectDemo(
  { projects, clock }: MakingSources,
  content: DemoContent,
  comment: string,
): Promise<void> {
  const change = { action: 'project.add', by: content.seat, comment } as const;
  for (const project of content.projects(clock.today())) await projects.add(DEMO_ASKER, project, change);
}
