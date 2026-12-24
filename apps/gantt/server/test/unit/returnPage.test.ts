// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The page a sign-in ends on: one of the copy's own that a person may start from, and its start for anything else.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { returnPage, toldOn } from '../../src/domain/returnPage.ts';

/** The copy's address in these tests. */
const HERE = 'https://vikha.local';

/** What is asked for, by why it is refused. */
const REFUSED: readonly (readonly [string, string])[] = [
  ['another site', 'https://evil.example/workspace/delete'],
  ['another site with no scheme', '//evil.example/workspace/delete'],
  ['this copy with its scheme and host', 'https://vikha.local/workspace/delete'],
  ['this copy with its host', '//vikha.local/workspace/delete'],
  ['an address of no host', '//'],
  ['a script', 'javascript:alert(1)//workspace/delete'],
  ['a path that does not start at the root', 'workspace/delete'],
  ['nothing', ''],
  ['a backslash that parts a host', String.raw`/\evil.example/workspace/delete`],
  ['a backslash that parts the path', String.raw`/workspace\delete`],
  ['a backslash in the query', String.raw`/workspace/delete?workspace=a\b`],
  ['a tab a browser drops', '/\t/evil.example/workspace/delete'],
  ['a new line a browser drops', '/workspace/de\nlete'],
  ['a new line in the query', '/workspace/delete?workspace=a\r\nSet-Cookie: x=1'],
  ['a space around it', ' /workspace/delete'],
  ['escaped slashes', '/%2F%2Fevil.example/workspace/delete'],
  ['an escaped backslash', '/%5Cevil.example'],
  ['an escaped letter of a page', '/%77orkspace/delete'],
  ['steps up to a page', '/ds/../workspace/delete'],
  ['a fragment', '/workspace/delete#x'],
  ["a token in an invitation's fragment", '/invite#token-1'],
  ['a fragment of the start that names no view', '/#token-1'],
  ["a view over the start's query", '/?new=workspace#/portfolio'],
  ['a view of another site', '//evil.example/#/portfolio'],
  ['a new line in a view', '/#/portfolio\r\nSet-Cookie: x=1'],
  ['a view longer than a page is', `/#/tasks?q=${'a'.repeat(2038)}`],
  ["the sign-in's own start", '/auth/start/google'],
  ["the sign-in's own answer", '/auth/back?code=code-1'],
  ['an answer of the api', '/api/session'],
  ["an AI client's request, which may send the browser on", '/mcp/authorize?client_id=c'],
  ['a page under the page', '/workspace/delete/more'],
  ['a page longer than one is', `/workspace/delete?workspace=${'a'.repeat(2021)}`],
  ['a page under the consent window', '/connect/more?client_id=c'],
  ["what an invitation's page asks of the server", '/api/invitations/accept'],
  ['a page under the invitation’s', '/invite/more'],
  ['a page that starts as the consent window does', '/connections'],
  ["a client's request longer than a page is", `/connect?state=${'a'.repeat(2034)}`],
];

for (const [why, asked] of REFUSED) {
  test(`${why} is refused: the sign-in ends on the start`, () => {
    assert.equal(returnPage(asked, HERE), '/');
  });
}

test("the workspace's delete page is ended on as it was asked for, up to the longest one", () => {
  const longest = `/workspace/delete?workspace=${'a'.repeat(2020)}`;
  const pages = ['/workspace/delete', '/workspace/delete?workspace=lumen-1', longest];
  assert.deepEqual(
    pages.map((page) => returnPage(page, HERE)),
    ['/workspace/delete', '/workspace/delete?workspace=lumen-1', longest],
  );
});

test("the consent window's own address is ended on with a client's request whole, up to the longest page", () => {
  const request = '/connect?client_id=c&redirect_uri=https%3A%2F%2Fagent.acme.example%2Fcb&state=s-1';
  const longest = `/connect?state=${'a'.repeat(2033)}`;
  assert.deepEqual([returnPage(request, HERE), returnPage(longest, HERE)], [request, longest]);
});

test('#433 AC5: a view of the plan is ended on with all its address names, up to the longest page', () => {
  const longest = `/#/tasks?q=${'a'.repeat(2037)}`;
  const views = ['/#/project?item=prj:p1', '/#/tasks?fp=p1,p3&page=1&item=LW-120', '/#/tasks?q=two%20words', longest];
  assert.deepEqual(
    views.map((view) => returnPage(view, HERE)),
    views,
  );
});

test('#433 AC5: why a sign-in was refused is told in the query of its page, before the view', () => {
  assert.deepEqual(
    ['/', '/workspace/delete?workspace=lumen-1', '/#/tasks?page=1'].map((page) => toldOn(page, 'signIn=no')),
    ['/?signIn=no', '/workspace/delete?workspace=lumen-1&signIn=no', '/?signIn=no#/tasks?page=1'],
  );
});

test("an invitation's page is ended on, told why its sign-in was refused or not", () => {
  assert.deepEqual(
    [returnPage('/invite', HERE), returnPage('/invite?signIn=no', HERE)],
    ['/invite', '/invite?signIn=no'],
  );
});

test('a copy on its own machine ends on its page too, at its own port', () => {
  assert.equal(returnPage('/workspace/delete', 'http://127.0.0.1:63200'), '/workspace/delete');
});
