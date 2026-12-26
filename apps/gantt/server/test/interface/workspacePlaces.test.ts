// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Each workspace at its own address (#385): what a browser is answered there, by the sign-ins it keeps, at the copy's
 * own address beside it, and at an address no workspace has.
 *
 * @remarks
 * Called without a socket. Ola and Omar, entered by name, are in Acme and Quillbrook; nobody is in Lumen Works.
 */
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'vitest';
import { z } from 'zod';
import { nameEmail } from '../../src/domain/enteredNames.ts';
import {
  ACME,
  enterAt,
  HOME,
  hostBrowser,
  HostBrowser,
  LUMEN,
  openAt,
  pickAt,
  QUILLBROOK,
  said,
  type AnswerAt,
} from '../hostBrowser.ts';
import { switcherApp } from '../switcherApp.ts';
import { makeMembership } from '../switching.ts';

/** The refusal of a person who is not in the workspace at the address. */
const NOT_IN = { error: 'You are not in the workspace at this address', reason: 'not-a-member' };

/** The answer at an address no workspace has. */
const NOWHERE = { error: 'There is no workspace at this address', reason: 'no-workspace', home: HOME };

/** The requests that read or change a workspace, or the copy from inside one. */
const CLOSED = [
  ['GET', '/api/plan'],
  ['GET', '/api/workspace/problems'],
  ['GET', '/api/changes'],
  ['GET', '/api/workspaces/address?address=studio'],
  ['GET', '/api/updates'],
  ['GET', '/mcp/consent'],
] as const;

test('AC1: an address opens its workspace, whichever was open before, and changes nothing at the others', async () => {
  const browser = await hostBrowser();
  await enterAt(browser, HOME);
  await pickAt(browser, HOME, 'workspace-1');
  const opened: unknown[] = [];
  for (const origin of [QUILLBROOK, ACME, HOME, QUILLBROOK]) opened.push(await openAt(browser, origin));
  assert.deepEqual(opened, ['Quillbrook', 'Acme', 'Acme', 'Quillbrook']);
});

test('AC1: what is served at an address is its workspace’s, though another is open at the copy’s own', async () => {
  const browser = await hostBrowser();
  await enterAt(browser, HOME);
  await pickAt(browser, HOME, 'workspace-1');
  const saved = await browser.ask(`${QUILLBROOK}/api/workspace`);
  assert.deepEqual([saved.status, said(saved).workspace], [200, { name: 'Quillbrook' }]);
});

test('AC1: of several sign-ins the one whose person is in the workspace opens it, entered with it or not', async () => {
  const browser = await hostBrowser({}, { others: { [nameEmail('Omar')]: [makeMembership({ id: 'lumen-1' })] } });
  await enterAt(browser, HOME, 'Omar');
  await enterAt(browser, QUILLBROOK, 'Ola');
  const people: unknown[] = [];
  for (const origin of [LUMEN, QUILLBROOK]) {
    const answer = await browser.ask(`${origin}/api/session`);
    people.push([answer.status, said(answer).person?.name]);
  }
  assert.deepEqual(people, [
    [200, 'Omar'],
    [200, 'Ola'],
  ]);
});

test('AC1: a workspace opened at its address is listed by the browser under that sign-in from then on, once', async () => {
  const browser = await hostBrowser();
  await enterAt(browser, HOME);
  await pickAt(browser, HOME, 'workspace-1');
  await browser.ask(`${QUILLBROOK}/api/session`);
  const [first = '', ...more] = browser.set.filter((line) => line.startsWith('vikha_on_')).slice(-1);
  const value = /^vikha_on_[^=]+=([^;]+)/u.exec(first)?.[1] ?? '';
  const kept: unknown = JSON.parse(Buffer.from(value, 'base64url').toString());
  const { entered } = z.object({ entered: z.unknown() }).parse(kept);
  const before = browser.set.length;
  await browser.ask(`${QUILLBROOK}/api/session`);
  assert.deepEqual(
    [entered, more, browser.set.length],
    [
      [
        { id: 'workspace-1', name: 'Acme' },
        { id: 'quill-1', name: 'Quillbrook' },
      ],
      [],
      before,
    ],
  );
});

test('AC2: the list, a switch and an add say where each workspace opens, and it opens there with no sign-in', async () => {
  const browser = await hostBrowser();
  await enterAt(browser, ACME);
  const list = await browser.ask(`${ACME}/api/workspaces`);
  const rows = said(list).workspaces.map((row) => row.url);
  const switched = await browser.ask(`${ACME}/api/session`, { method: 'PUT', body: { workspace: 'quill-1' } });
  const added = await browser.ask(`${ACME}/api/workspaces`, {
    method: 'POST',
    body: { name: 'Studio', address: 'studio' },
  });
  const session = await browser.ask(`${QUILLBROOK}/api/session`);
  assert.deepEqual(
    [rows, switched.body, added.status, said(added).url, session.status, await openAt(browser, ACME)],
    [
      [ACME, QUILLBROOK],
      { workspace: { id: 'quill-1', name: 'Quillbrook' }, url: QUILLBROOK },
      ...[201, 'https://studio.vikha.local', 200, 'Acme'],
    ],
  );
});

test('AC2, AC6: a switch at the copy’s own address opens the workspace there too, as before addresses', async () => {
  const browser = await hostBrowser();
  await enterAt(browser, HOME);
  await browser.ask(`${HOME}/api/session`, { method: 'PUT', body: { workspace: 'quill-1' } });
  assert.deepEqual([await openAt(browser, HOME), await openAt(browser, ACME)], ['Quillbrook', 'Acme']);
});

test('AC3: nobody signed in is asked to sign in at the address, and served nothing, on a copy with no sign-in too', async () => {
  const browser = await hostBrowser({ signIn: null });
  const statuses: number[] = [];
  for (const [method, path] of CLOSED) statuses.push((await browser.ask(`${QUILLBROOK}${path}`, { method })).status);
  const session = await browser.ask(`${QUILLBROOK}/api/session`);
  assert.deepEqual([statuses, session.status, said(session).ways], [CLOSED.map(() => 401), 401, ['name']]);
});

test('AC3: a name in the workspace entered at its address opens that workspace, not the person’s first', async () => {
  const browser = await hostBrowser();
  assert.deepEqual([await enterAt(browser, QUILLBROOK), await openAt(browser, QUILLBROOK)], [200, 'Quillbrook']);
});

test('AC4: a name not in the workspace is refused at its address, and nothing is kept for it', async () => {
  const browser = await hostBrowser();
  const answers: AnswerAt[] = [];
  for (const name of ['Ola', 'Nadia']) {
    answers.push(await browser.ask(`${LUMEN}/api/who`, { method: 'POST', body: { name } }));
  }
  const { body } = await browser.ask(`${HOME}/api/session`);
  const refused = { status: 403, body: { error: 'This name is not in the workspace at this address' }, to: null };
  assert.deepEqual([answers, said({ body }).names?.includes('Nadia'), browser.set], [[refused, refused], false, []]);
});

test('AC4: a person signed in who is not in the workspace is refused everywhere there, and told nothing of it', async () => {
  const browser = await hostBrowser();
  await enterAt(browser, HOME);
  const answers: AnswerAt[] = [];
  for (const [method, path] of CLOSED) answers.push(await browser.ask(`${LUMEN}${path}`, { method }));
  const added = await browser.ask(`${LUMEN}/api/workspaces`, { method: 'POST', body: { name: 'Studio' } });
  const session = await browser.ask(`${LUMEN}/api/session`);
  const refused = { status: 403, body: NOT_IN, to: null };
  assert.deepEqual(
    [answers, added, session],
    [CLOSED.map(() => refused), refused, { ...refused, body: { ...NOT_IN, ways: ['name'], email: null } }],
  );
});

test('AC4: when the workspace found for a member is another than the address’s, it is refused, never served', async () => {
  const browser = await hostBrowser({}, { others: { [nameEmail('Omar')]: [makeMembership({ id: 'lumen-1' })] } });
  await enterAt(browser, HOME, 'Omar');
  assert.deepEqual(await browser.ask(`${LUMEN}/api/workspace`), { status: 403, body: NOT_IN, to: null });
});

test('AC4: a person refused at an address still lists their workspaces, goes to one, and may sign out', async () => {
  const browser = await hostBrowser();
  await enterAt(browser, HOME);
  const open = await openAt(browser, LUMEN);
  const switched = await browser.ask(`${LUMEN}/api/session`, { method: 'PUT', body: { workspace: 'workspace-1' } });
  const out = await browser.ask(`${LUMEN}/api/sign-out`, { method: 'POST' });
  const after = await browser.ask(`${HOME}/api/session`);
  assert.deepEqual([open, said(switched).url, out.status, after.status], [null, ACME, 204, 401]);
});

test('AC5: an address no workspace has says so to everyone, for every request but the page and the health', async () => {
  const { app, root } = await switcherApp({}, { hosts: ['vikha.local', '*.vikha.local'] });
  writeFileSync(join(root, 'index.html'), '<p>page</p>');
  const browser = new HostBrowser(app);
  await enterAt(browser, HOME);
  const answers: AnswerAt[] = [];
  const paths = ['/api/session', '/api/plan', '/auth/start/google', '/mcp', '/.well-known/oauth-protected-resource'];
  for (const path of paths) answers.push(await browser.ask(`https://nobody.vikha.local${path}`));
  const others: number[] = [];
  for (const path of ['/', '/health', '/apiary'])
    others.push((await browser.ask(`https://nobody.vikha.local${path}`)).status);
  const gone = { status: 404, body: NOWHERE, to: null };
  assert.deepEqual([answers, others], [paths.map(() => gone), [200, 200, 404]]);
});

test('AC6: a copy whose settings give no names to workspaces answers none and offers none', async () => {
  const browser = await hostBrowser({}, { hosts: ['vikha.local'] });
  await enterAt(browser, HOME);
  const { body } = await browser.ask(`${HOME}/api/workspaces`);
  const refused = await browser.ask(`${ACME}/api/session`);
  assert.deepEqual(
    [said({ body }).workspaces.map((row) => 'url' in row), refused.status, browser.names('acme.vikha.local')],
    [[false, false], 403, []],
  );
});

test('AC6: at the machine’s own names the copy is as before: no address offered, its cookies its own', async () => {
  const browser = await hostBrowser();
  await enterAt(browser, 'http://127.0.0.1:63200');
  const { body } = await browser.ask('http://127.0.0.1:63200/api/workspaces');
  assert.deepEqual(
    [said({ body }).workspaces.map((row) => 'url' in row), browser.set.filter((line) => line.includes('Domain='))],
    [[false, false], []],
  );
});

test('a write at or from a workspace’s address comes only from that address’s own page; the copy’s own names mix as before', async () => {
  const browser = await hostBrowser();
  const at = 'http://127.0.0.1:63200';
  const pairs = [
    [ACME, ACME],
    [ACME, QUILLBROOK],
    [ACME, HOME],
    [HOME, ACME],
    [at, HOME],
    [ACME, undefined],
  ] as const;
  const statuses: number[] = [];
  for (const [to, origin] of pairs) {
    const from = origin === undefined ? {} : { origin };
    statuses.push((await browser.ask(`${to}/api/who`, { method: 'POST', body: { name: 'Ola' }, ...from })).status);
  }
  const read = await browser.ask(`${ACME}/api/session`, { origin: QUILLBROOK });
  const crossed = await browser.ask(`${ACME}/api/who`, { method: 'POST', body: { name: 'Ola' }, origin: HOME });
  assert.deepEqual(
    [statuses, read.status, crossed.body],
    [[200, 403, 403, 403, 200, 200], 200, { error: 'This request came from another address' }],
  );
});

test('#709 AC5: at the copy’s own address the API answers from the workspace opened last, and the server sends no page elsewhere', async () => {
  const { app, root } = await switcherApp({}, { hosts: ['vikha.local', '*.vikha.local'] });
  writeFileSync(join(root, 'index.html'), '<p>page</p>');
  const browser = new HostBrowser(app);
  await enterAt(browser, HOME);
  await pickAt(browser, HOME, 'quill-1');
  const saved = await browser.ask(`${HOME}/api/workspace`);
  const page = await browser.ask(`${HOME}/`, { accept: 'text/html' });
  assert.deepEqual(
    [saved.status, said(saved).workspace, await openAt(browser, HOME), page],
    [200, { name: 'Quillbrook' }, 'Quillbrook', { status: 200, body: '<p>page</p>', to: null }],
  );
});

test('#709: the session at a workspace’s address says the copy’s own, and the machine’s own none, as it was', async () => {
  const browser = await hostBrowser();
  const answers: unknown[] = [];
  for (const origin of [ACME, `${ACME}:8443`, HOME, 'http://127.0.0.1:63200']) {
    await enterAt(browser, origin);
    const { status, body } = await browser.ask(`${origin}/api/session`);
    answers.push([status, said({ body }).home, Object.keys(z.record(z.string(), z.unknown()).parse(body)).join()]);
  }
  const before = 'person,ways,empty,names';
  assert.deepEqual(answers, [
    [200, HOME, `${before},home`],
    [200, `${HOME}:8443`, `${before},home`],
    [200, undefined, `${before},lead`],
    [200, undefined, before],
  ]);
});

test('#709: a copy that gives no workspace an address says none of its own in the session', async () => {
  const browser = await hostBrowser({}, { hosts: ['vikha.local'] });
  await enterAt(browser, HOME);
  const { status, body } = await browser.ask(`${HOME}/api/session`);
  assert.deepEqual([status, 'home' in Object(body)], [200, false]);
});
