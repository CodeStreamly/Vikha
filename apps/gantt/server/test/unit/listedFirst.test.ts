// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Whose team a workspace is listed by: the one a copy's environment speaks for by the team it goes by, which may be a
 * file's, and any other by the one its row keeps, read with those of the rest.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { CopyWorkspaces } from '../../src/application/copyWorkspaces.ts';
import type { Parts } from '../../src/application/copyParts.ts';
import type { SeatsRead } from '../../src/application/listPorts.ts';
import { TeamAccess } from '../../src/application/teamAccess.ts';
import { CopyWorkspace } from '../../src/application/workspace.ts';
import type { ListedWorkspace } from '../../src/application/workspacePorts.ts';
import { teamFrom } from '../../src/domain/team.ts';
import type { Workspace, WorkspaceSettings } from '../../src/domain/workspace.ts';
import { makeKeptWorkspace, openCopy } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { MemorySeats } from '../memorySeats.ts';
import { makeOpening, MemoryVisits, MemoryWorkspaces } from '../memoryWorkspaces.ts';
import { makeTeammate, makeTeamToml, makeWorkspaceSettings } from '../workspaces.ts';

/** The list of Omar, whom the file names and the row does not, over a workspace of this origin. */
async function listedToOmar(origin: WorkspaceSettings['origin']): Promise<ListedWorkspace[]> {
  const settings = makeWorkspaceSettings({ origin, team: makeTeamToml() });
  const { copy, deps, store, belonging, members } = await openCopy(
    new MemoryWorkspaces(makeKeptWorkspace({ settings })),
  );
  const filed = teamFrom(makeTeamToml({ person: [makeTeammate()] }));
  const partsOf = async (held: Workspace | null): Promise<Parts> => {
    return { ...(await deps.partsOf(held)), team: { read: () => Promise.resolve(filed) } };
  };
  const first = await CopyWorkspace.open({ ...deps, partsOf }, copy.held());
  const teamOf = (held: CopyWorkspace, seats?: SeatsRead): TeamAccess => new TeamAccess(held, members, { seats });
  const seats = new MemorySeats({ store, members, visits: new MemoryVisits() });
  const open = (): Promise<CopyWorkspace> => Promise.resolve(first);
  const workspaces = new CopyWorkspaces(first, makeOpening({ store, belonging, open, teamOf, seats }));
  return workspaces.listedFor(['workspace-1'], makeEmail('omar'));
}

test.each([
  { origin: 'environment', listed: [['member', 1]] },
  { origin: 'made', listed: [] },
] as const)('a workspace of the origin $origin is listed by the team it goes by', async ({ origin, listed }) => {
  const rows = await listedToOmar(origin);
  assert.deepEqual(
    rows.map(({ role, members }) => [role, members]),
    listed,
  );
});
