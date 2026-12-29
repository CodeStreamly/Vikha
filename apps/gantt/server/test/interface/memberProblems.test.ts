// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Where problems go, read by every member (#338): `GET /api/workspace/problems` answers the owner's choice and nothing
 * else of the settings, to one who may not view them too; a stranger and one who left get nothing; an open page of one
 * without the settings is told when the choice changes.
 *
 * @remarks
 * Called without a socket, as the router answers; Dana (`access-1`) is on the team, Nadia owns the workspace.
 */
import assert from 'node:assert/strict';
import { workspaceMember, type WorkspaceMember, type WorkspaceProblems } from '@vikha/domain';
import { test } from 'vitest';
import type { CopyWorkspace } from '../../src/application/workspace.ts';
import { makeApp } from '../../src/interface/http.ts';
import { followedOver } from '../changing.ts';
import { MemoryMembers } from '../memoryMembers.ts';
import { makeEmail } from '../factories.ts';
import { folder, KeptReports, services } from '../serving.ts';
import { makeSignedInApp } from '../signedIn.ts';
import { makeWorkspaceChange, makeSaver } from '../workspaces.ts';
import { makeRights } from '../rights.ts';

/** Every choice the owner has, the first again last. */
function makeChoices(): readonly WorkspaceProblems[] {
  return [
    { to: 'off' },
    { to: 'link', link: 'https://forms.lumen.example/bugs' },
    { to: 'email', email: makeEmail('help') },
    { to: 'github' },
    { to: 'off' },
  ];
}

/** Nadia's save of where problems go, the workspace still named Acme and its calendar the same. */
async function choose(copy: CopyWorkspace, problems: WorkspaceProblems): Promise<void> {
  const entry = { by: makeEmail('nadia'), comment: '', summary: 'Where problems go' };
  const same = { name: 'Acme', calendar: copy.held()?.settings.timeOff.calendarId ?? '' };
  await copy.change(makeWorkspaceChange({ ...same, token: 'token-2', problems }), entry, makeSaver());
}

/** A read of this path from the app, by the browser with this cookie. */
async function readFrom(
  app: ReturnType<typeof makeApp>,
  path: string,
  cookie = 'vikha_access=access-1',
): Promise<readonly [number, unknown]> {
  const answer = await app.fetch(
    new Request(`http://127.0.0.1${path}`, { headers: { Host: '127.0.0.1', Cookie: cookie } }),
  );
  return [answer.status, await answer.json()];
}

/** Nadia's workspace with Dana in it in this role and state. */
async function withDana(over: Pick<WorkspaceMember, 'role'> & Partial<Pick<WorkspaceMember, 'state'>>) {
  const members = new MemoryMembers();
  const member = workspaceMember({ email: makeEmail(), person: 'dev-1', ...over });
  await members.keep('workspace-1', { member, by: makeEmail('nadia'), note: '' });
  return makeSignedInApp(makeEmail('nadia'), members);
}

test('AC6: a member who may not view the settings reads each choice of the owner, and it again once chosen back', async () => {
  const { app, memory } = await withDana({ role: 'member' });
  const answers: unknown[] = [];
  for (const problems of makeChoices()) {
    await choose(memory.copy, problems);
    answers.push(await readFrom(app, '/api/workspace/problems'));
  }
  assert.deepEqual(answers, [
    [200, { to: 'off' }],
    [200, { to: 'link', link: 'https://forms.lumen.example/bugs' }],
    [200, { to: 'email', email: makeEmail('help') }],
    [200, { to: 'github' }],
    [200, { to: 'off' }],
  ]);
  assert.equal((await readFrom(app, '/api/workspace'))[0], 403);
});

test('AC6: a manager, who views the settings, and a client read the same choice', async () => {
  const roles = ['manager', 'client'] as const;
  const answers = await Promise.all(
    roles.map(async (role) => {
      const { app, memory } = await withDana({ role });
      await choose(memory.copy, { to: 'off' });
      return readFrom(app, '/api/workspace/problems');
    }),
  );
  assert.deepEqual(answers, [
    [200, { to: 'off' }],
    [200, { to: 'off' }],
  ]);
});

test('one who left the workspace is refused 403, and a browser nobody signed in with 401', async () => {
  const { app } = await withDana({ role: 'member', state: 'left' });
  const left = await readFrom(app, '/api/workspace/problems');
  const nobody = await readFrom(app, '/api/workspace/problems', 'vikha_access=nobody');
  assert.deepEqual([left, nobody[0]], [[403, { error: 'You are not in this workspace' }], 401]);
});

test('AC6: a workspace whose owner never chose answers Vikha’s developers on GitHub', async () => {
  const root = folder();
  const app = makeApp(await services(root, new KeptReports()), { static: root, hosts: new Set() });
  assert.deepEqual(await readFrom(app, '/api/workspace/problems', ''), [200, { to: 'github' }]);
});

test('AC6: an open page of one without the settings is told each time the choice changes, the first mark back with it', async () => {
  const over = await services(folder(), new KeptReports());
  const { changes, feed } = followedOver(over);
  await choose(over.workspace, { to: 'github' });
  const stop = new AbortController();
  const member = { rights: () => Promise.resolve(makeRights({ role: 'member' })), email: makeEmail(), held: null };
  const marks = changes.marks(member, stop.signal);
  const first = (await marks.next()).value;
  await choose(over.workspace, { to: 'off' });
  feed.tell('workspace-1');
  const off = (await marks.next()).value;
  await choose(over.workspace, { to: 'github' });
  feed.tell('workspace-1');
  const back = (await marks.next()).value;
  stop.abort();
  assert.deepEqual([typeof first, first === off, first === back], ['string', false, true]);
});
