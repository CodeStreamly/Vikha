// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Exporting the workspace or one of its projects: read through the plan and the settings the page reads, for whoever
 * asks.
 *
 * @security whoever exports - the file is read as the page reads the plan and the settings for them, and holds no more
 */
import type { WorkspaceExport } from '@vikha/domain';
import { exported } from '../domain/exporting.ts';
import { RefusedError } from '../domain/recording.ts';
import { viewerOf, type ReadingAsker } from './author.ts';
import { workspaceSources, type WorkspaceGiven } from './copyParts.ts';
import { planToRead } from './planAsked.ts';
import type { Clock } from './ports.ts';
import type { PlanService } from './refresh.ts';
import type { CopyWorkspace } from './workspace.ts';
import { workspaceView } from './workspaceView.ts';

/** What a file is exported from: the plan as last built, the workspace held, its clock, Vikha's version. */
interface ExportSources {
  readonly plans: Pick<PlanService, 'last'>;
  readonly copy: CopyWorkspace;
  readonly clock: Clock;
  readonly version: string;
}

/** The sources of one workspace's file, over whichever workspace the copy holds at each export. */
export function exportSources(of: WorkspaceGiven<CopyWorkspace> & { readonly version: string }): ExportSources {
  return { ...workspaceSources(of), version: of.version };
}

/**
 * The file of the workspace (`project` null) or of one project, holding what the asker may see.
 *
 * @throws RefusedError when the copy holds no workspace; UnknownProjectError when the project is not among those the
 * asker sees.
 */
export async function exportWorkspace(
  { plans, copy, clock, version }: ExportSources,
  project: string | null,
  reader: ReadingAsker,
): Promise<WorkspaceExport> {
  const { built, asker } = await planToRead(plans, reader);
  const [{ plan }, view] = [built, await workspaceView(copy, asker)];
  if (view === null) throw new RefusedError('This copy holds no workspace');
  const from = { plan, view, madeBy: version, madeAt: clock.minute() };
  return exported(from, await viewerOf(copy, asker), project);
}
