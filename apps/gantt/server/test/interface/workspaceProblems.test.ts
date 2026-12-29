// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Where problems go saved over HTTP (#324, AC6): `PUT /api/workspace` keeps the team's https form, an admin's e-mail
 * or nowhere for one who may edit the settings and answers it back; a form not on https, with a login in it, or an
 * address that is no e-mail is malformed; one without the settings' edit right is refused 403 and nothing changes.
 *
 * @remarks
 * Called without a socket, as the router answers; Dana (`access-1`) owns the workspace unless a test makes her a
 * manager of Nadia's.
 */
import assert from 'node:assert/strict';
import { workspaceMember, type WorkspaceProblems } from '@vikha/domain';
import { test } from 'vitest';
import { MemoryMembers } from '../memoryMembers.ts';
import { makeEmail } from '../factories.ts';
import { asDana, makeSignedInApp } from '../signedIn.ts';
import { makeWorkspaceChange } from '../workspaces.ts';

/** A save's body: the settings with this choice of where problems go, and why. */
function saveOf(problems: WorkspaceProblems | Record<string, unknown>): string {
  const why = { comment: '', summary: 'Where problems go: Vikha’s developers on GitHub → Your team’s form' };
  return JSON.stringify({ workspace: { ...makeWorkspaceChange({ token: 'token-2' }), problems }, why });
}

/** The answer's workspace's choice of where problems go. */
function problemsIn(body: unknown): unknown {
  const workspace: unknown = typeof body === 'object' && body !== null ? Reflect.get(body, 'workspace') : null;
  return typeof workspace === 'object' && workspace !== null ? Reflect.get(workspace, 'problems') : null;
}

test('AC6: the owner’s choice of a form, an e-mail or nowhere is kept, logged, and answered back', async () => {
  const { app, memory } = await makeSignedInApp(makeEmail());
  const choices: WorkspaceProblems[] = [
    { to: 'link', link: 'https://forms.lumen.example/bugs?team=web' },
    { to: 'email', email: makeEmail('help') },
    { to: 'off' },
  ];
  const answers: [number, unknown][] = [];
  for (const problems of choices) {
    const body = saveOf(problems);
    const headers = { Host: '127.0.0.1', 'Content-Type': 'application/json', Cookie: 'vikha_access=access-1' };
    const init = { method: 'PUT', body, headers: { ...headers, 'Content-Length': String(body.length) } };
    const answer = await app.fetch(new Request('http://127.0.0.1/api/workspace', init));
    answers.push([answer.status, problemsIn(await answer.json())]);
  }
  assert.deepEqual(answers, [
    [200, choices[0]],
    [200, choices[1]],
    [200, choices[2]],
  ]);
  assert.deepEqual([memory.store.kept?.settings.problems, memory.store.log.length], [{ to: 'off' }, 3]);
});

test('AC6: a form not on https or with a login in it, an address that is no e-mail, or an unknown choice is malformed', async () => {
  const send = await asDana(makeEmail());
  const bodies = [
    saveOf({ to: 'link', link: 'http://forms.lumen.example' }),
    saveOf({ to: 'link', link: `https://${['me', 'secret'].join(':')}@forms.lumen.example` }),
    saveOf({ to: 'link', link: 'javascript:alert(1)' }),
    saveOf({ to: 'email', email: 'help at lumen' }),
    saveOf({ to: 'email', email: makeEmail('help'), link: 'https://forms.lumen.example' }),
    saveOf({ to: 'slack' }),
  ];
  const statuses = await Promise.all(bodies.map(async (body) => (await send('/api/workspace', 'PUT', body))[0]));
  assert.deepEqual(statuses, [400, 400, 400, 400, 400, 400]);
});

test('AC6: a person without the settings’ edit right may not change where problems go: 403', async () => {
  const members = new MemoryMembers();
  const member = workspaceMember({ email: makeEmail(), person: 'dev-1', role: 'manager', access: {} });
  await members.keep('workspace-1', { member, by: makeEmail('nadia'), note: '' });
  const send = await asDana(makeEmail('nadia'), members);
  assert.deepEqual(await send('/api/workspace', 'PUT', saveOf({ to: 'off' })), [
    403,
    { error: 'You may not edit the settings of this workspace' },
  ]);
});
