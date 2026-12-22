// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The invented workspace development runs on (`apps/gantt/seed/`), as the plan the server builds from it.
 */
import type { GanttPlan } from '@vikha/domain';
import { buildPlan } from '../src/domain/plan.ts';
import { JiraCache } from '../src/infrastructure/atlassian/cache.ts';
import { taskOf } from '../src/infrastructure/atlassian/tasks.ts';
import { TomlTeamFile } from '../src/infrastructure/files.ts';
import { REPOSITORY } from './support.ts';

/** The seed folder. */
export const SEED = new URL('apps/gantt/seed/', REPOSITORY).pathname;

/** The seed's plan on 11 Dec 2026, built as the server builds it from the cache and the team file. */
export function buildSeedPlan(): GanttPlan {
  const cache = new JiraCache(`${SEED}jira`);
  return buildPlan({
    tasks: cache.items().map((raw) => taskOf(raw)),
    team: new TomlTeamFile(`${SEED}team/config.toml`).readNow(),
    timeOff: [],
    priorities: {},
    today: '2026-12-11',
    asOf: cache.state().asOf ?? '',
    taskUrlBase: '',
  });
}
