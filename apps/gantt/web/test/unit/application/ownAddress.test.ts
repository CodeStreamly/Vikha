// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Where a page at the copy's own address is led (#709): to a workspace's address the server gave, and nowhere else. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ledAcross, ledTo, onlyHere, openHere, pageThere, samePageAt } from '../../../src/application/ownAddress.ts';

/** Acme, open, at its address. */
const ACME = { url: 'https://acme.vikha.local:8443', current: true };

/** The start at this host. */
function makeAt(hostname: string, pathname = '/') {
  return { hostname, pathname, search: '', hash: '' };
}

void test('AC1: a page is led only down from the copy’s own address, so never on from where it was led', () => {
  const hosts = ['vikha.local', 'acme.vikha.local', 'old.vikha.local', 'ha.local', 'other.example', '127.0.0.1'];
  assert.deepEqual(
    hosts.map((hostname) => ledTo(ACME, makeAt(hostname))),
    ['https://acme.vikha.local:8443/', null, null, null, null, null],
  );
});

void test('AC1: an address that only holds the copy’s own, or ends like it, is not under it', () => {
  const urls = ['https://acme.vikha.local.evil.example', 'https://evilvikha.local', 'https://vikha.local'];
  assert.deepEqual(
    urls.map((url) => ledTo({ url }, makeAt('vikha.local'))),
    [null, null, null],
  );
});

void test('#709: a workspace a link names is gone to from any other address, and nowhere from its own or with none', () => {
  const hosts = ['vikha.local', 'lumen.vikha.local', 'acme.vikha.local'];
  assert.deepEqual(
    [...hosts.map((hostname) => ledAcross(ACME, makeAt(hostname))), ledAcross({ url: null }, makeAt('vikha.local'))],
    ['https://acme.vikha.local:8443/', 'https://acme.vikha.local:8443/', null, null],
  );
});

void test('AC1: the only workspace is the one to go to from the copy’s own address; from its own, or beside another, none is', () => {
  const [above, there] = [makeAt('vikha.local'), makeAt('acme.vikha.local')];
  const beside = [ACME, { url: 'https://lumen.vikha.local:8443', current: false }];
  assert.deepEqual(
    [onlyHere([ACME], above), onlyHere([ACME], there), onlyHere(beside, above), onlyHere(null, above)],
    [ACME, undefined, undefined, undefined],
  );
});

void test('AC1: the host is the workspace’s whatever the page asked for looks like', () => {
  const asked = ['//evil.example/x', '/\\evil.example', '/@evil.example'];
  assert.deepEqual(
    asked.map((pathname) => new URL(samePageAt(ACME.url, makeAt('vikha.local', pathname))).host),
    asked.map(() => 'acme.vikha.local:8443'),
  );
});

void test('AC2: the page asked for is opened at the workspace’s address; where it has none the copy’s start is, as it is', () => {
  const at = { pathname: '/', search: '?setup=workspace', hash: '#/tasks' };
  assert.deepEqual(
    ['https://acme.vikha.local:8443', '/'].map((url) => pageThere(url, at)),
    ['https://acme.vikha.local:8443/?setup=workspace#/tasks', '/'],
  );
});

void test('AC4: with no workspace, or none with an address, a page is led nowhere and what is open stays open', () => {
  const [plain, at] = [{ url: null, current: true }, makeAt('vikha.local')];
  assert.deepEqual(
    [ledTo(undefined, at), ledTo(plain, at), openHere([plain], at), openHere(null, at)],
    [null, null, [plain], null],
  );
});

void test('AC2: at the copy’s own address none is open, one without an address beside the others too', () => {
  const rows = [{ url: null, current: true }, ACME];
  const opened = [makeAt('vikha.local'), makeAt('acme.vikha.local')].map((at) => openHere(rows, at));
  assert.deepEqual(
    opened.map((shown) => shown?.map(({ current }) => current)),
    [
      [false, false],
      [true, true],
    ],
  );
});
