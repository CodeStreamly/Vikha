// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A save of the workspace's settings on a real PostgreSQL: the name, settings (where problems go, #324 AC6, and the icon, #387 AC6, among them)
 * and sealed tokens kept and read back on the next start, an entry in its history with who and why, a tracker match kept the same way, and the history
 * wiped with the workspace.
 */
import assert from 'node:assert/strict';
import { sql } from 'kysely';
import { test } from 'vitest';
import { DbWorkspaces } from '../../src/infrastructure/database/workspaces.ts';
import { Sealer } from '../../src/infrastructure/sealing.ts';
import { changedWorkspace } from '../../src/domain/workspaceChange.ts';
import { withMatch } from '../../src/domain/trackerMatch.ts';
import { makeEmail } from '../factories.ts';
import {
  makeAutomation,
  makeIcon,
  makeKey,
  makeTeamToml,
  makeWorkspaceChange,
  makeWorkspaceDraft,
} from '../workspaces.ts';
import { withMigrated } from './databases.ts';
import type { Kysely } from 'kysely';
import type { Database } from '../../src/infrastructure/database/schema.ts';

/** Why the save was made. */
function makeEntry(): { by: string; comment: string; summary: string } {
  return { by: makeEmail('nadia'), comment: '', summary: 'Name: Acme → Lumen Works' };
}

/** The history's rows, each with whether the sealed tokens hold the token as typed. */
async function logOf(db: Kysely<Database>): Promise<unknown[]> {
  const { rows } = await sql<{ by_person: string; action: string; summary: string; comment: string; sealed: string }>`
    SELECT by_person, action, summary, comment, (SELECT secrets FROM workspaces) AS sealed FROM workspace_log`.execute(
    db,
  );
  return rows.map(({ sealed, ...row }) => [row, sealed.includes('token-2')]);
}

test('a save is read back over a new store, its token sealed, and its history says who and why', async () => {
  await withMigrated(async (db) => {
    const store = new DbWorkspaces(db, new Sealer(makeKey()));
    const kept = await store.keepFirst(
      makeWorkspaceDraft({ settings: { ...makeWorkspaceDraft().settings, team: makeTeamToml() } }),
    );
    assert.notEqual(kept, null);
    const ai = { on: false, provider: 'anthropic' as const, effort: 'high' as const };
    const problems = { to: 'email', email: makeEmail('help') } as const;
    const change = makeWorkspaceChange({ token: 'token-2', ai, automations: [makeAutomation()], problems });
    await store.keepChange(
      changedWorkspace(kept ?? { id: '', address: '', ...makeWorkspaceDraft() }, change, {}),
      makeEntry(),
    );
    const read = await new DbWorkspaces(db, new Sealer(makeKey())).first();
    const { name, secrets, settings } = read ?? makeWorkspaceDraft();
    assert.deepEqual(
      [name, secrets.trackerToken, settings.ai, settings.automations, settings.team?.timezone, settings.problems],
      ['Lumen Works', 'token-2', ai, [makeAutomation()], 'Europe/Warsaw', problems],
    );
    assert.deepEqual(await logOf(db), [
      [
        { by_person: makeEmail('nadia'), action: 'workspace.edit', summary: 'Name: Acme → Lumen Works', comment: '' },
        false,
      ],
    ]);
  });
});

test('who a person said they are in the tracker is read back over a new store, nobody said kept as nobody', async () => {
  await withMigrated(async (db) => {
    const store = new DbWorkspaces(db, new Sealer(makeKey()));
    const kept = (await store.keepFirst(makeWorkspaceDraft())) ?? { id: '', address: '', ...makeWorkspaceDraft() };
    const matched = withMatch(withMatch(kept, makeEmail('pat'), 'pm-1'), makeEmail('omar'), null);
    await store.keepChange(matched, { ...makeEntry(), summary: 'Matched to Pat in Jira' });
    const read = await new DbWorkspaces(db, new Sealer(makeKey())).first();
    assert.deepEqual(read?.settings.matches, { 'pat@acme.example': 'pm-1', 'omar@acme.example': null });
  });
});

test('a wipe takes the history of the settings with the workspace', async () => {
  await withMigrated(async (db) => {
    const store = new DbWorkspaces(db, new Sealer(makeKey()));
    const kept = await store.keepFirst(makeWorkspaceDraft());
    await store.keepChange(
      changedWorkspace(
        kept ?? { id: '', address: '', ...makeWorkspaceDraft() },
        makeWorkspaceChange({ token: 'token-2' }),
        {},
      ),
      makeEntry(),
    );
    await store.wipe(kept?.id ?? '');
    const { rows } = await sql<{ count: string }>`SELECT count(*)::text AS count FROM workspace_log`.execute(db);
    assert.deepEqual(rows, [{ count: '0' }]);
  });
});

test('#387 AC6: an icon put in is read back over a new store, and is gone once taken away', async () => {
  await withMigrated(async (db) => {
    const store = new DbWorkspaces(db, new Sealer(makeKey()));
    const first = await store.keepFirst(makeWorkspaceDraft());
    assert.ok(first !== null);
    const icons: unknown[] = [];
    for (const logo of [makeIcon(), null]) {
      await store.keepChange(changedWorkspace(first, makeWorkspaceChange({ logo, token: 'token-2' }), {}), makeEntry());
      icons.push((await new DbWorkspaces(db, new Sealer(makeKey())).first())?.settings.logo);
    }
    assert.deepEqual(icons, [makeIcon(), undefined]);
  });
});
