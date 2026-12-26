// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The command `open-by-name` run as an administrator runs it, over a real database (#768): the name kept, the workspace
 * its owner's by it, and what the command answers when it gives none.
 */
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'vitest';
import { main } from '../../src/commands.ts';
import { nameEmail } from '../../src/domain/enteredNames.ts';
import { sealerOf } from '../../src/environment.ts';
import { DbBelonging } from '../../src/infrastructure/database/belonging.ts';
import { DbWorkspaces } from '../../src/infrastructure/database/workspaces.ts';
import { makeEmail, makeWorld } from '../factories.ts';
import { folder } from '../serving.ts';
import { makeWorkspaceDraft, makeWorkspaceSettings } from '../workspaces.ts';
import { othersOn, withMigrated } from './databases.ts';

test('AC6: the command gives the name back to the workspace at the address, and lets the database go', async () => {
  await withMigrated(async (db, url) => {
    const settings = makeWorkspaceSettings({ owner: makeEmail('ola') });
    const [root, said] = [folder(), [] as string[]];
    const env = { CACHE_DIR: join(root, 'data'), STATIC_DIR: root, PORT: '0', DATABASE_URL: url };
    const workspaces = new DbWorkspaces(db, sealerOf(env));
    const kept = await workspaces.keepFirst(makeWorkspaceDraft({ settings }));
    const world = makeWorld({ env, say: (line: string) => said.push(line), stop: new AbortController().signal });
    const codes = [
      await main(['open-by-name', kept?.address ?? '', 'Priya'], world),
      await main(['open-by-name', 'quill', 'Priya'], world),
      await main(['open-by-name'], world),
    ];
    const own = await new DbBelonging(db).allOf(nameEmail('Priya'));
    const read = await workspaces.byId(kept?.id ?? '');
    assert.deepEqual([codes, own, said.length], [[0, 1, 2], [kept?.id], 3]);
    assert.deepEqual([read?.settings.owner, read?.settings.ownerName], [makeEmail('ola'), nameEmail('Priya')]);
    assert.equal(await othersOn(url), 1);
  });
});
