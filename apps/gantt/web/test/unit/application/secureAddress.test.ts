// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A page opened over http moves to the same address over https when the copy answers there, and stays where it is on
 * the machine's own names, over https already, or when nothing answers over https (which is reported).
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { moveToHttps, secureAddress } from '../../../src/application/secureAddress.ts';
import { reporter } from '../../fixtures.ts';

/** A page opened at `href`, the copy answering over https or failing with `failure`: what it probed and where it went. */
async function opened(href: string, failure: Error | null = null) {
  const [probed, went, heard]: [string[], string[], ReturnType<typeof reporter>] = [[], [], reporter()];
  const isMoving = await moveToHttps({
    location: { href, replace: (url) => went.push(url) },
    probe: (url) => {
      probed.push(url);
      return failure === null ? Promise.resolve() : Promise.reject(failure);
    },
    reporter: heard,
  });
  return { isMoving, probed, went, reports: heard.reports };
}

const ADDRESSES: readonly (readonly [string, string | null])[] = [
  ['http://vikha-team.local/', 'https://vikha-team.local/'],
  ['http://vikha-team.local/workspace/delete?a=1#money', 'https://vikha-team.local/workspace/delete?a=1#money'],
  ['http://vikha-team.local:63300/', 'https://vikha-team.local:63300/'],
  ['http://localhost.acme.example/', 'https://localhost.acme.example/'],
  ['https://vikha-team.local/', null],
  ['http://127.0.0.1:63300/', null],
  ['http://localhost:63300/', null],
  ['http://[::1]:63300/', null],
  ['http://vikha.localhost/', null],
];

for (const [href, secure] of ADDRESSES) {
  void test(`the https address of ${href} is ${secure ?? 'none to move to'}`, () => {
    assert.equal(secureAddress(href), secure);
  });
}

void test('a page opened over http goes to the same address over https once the copy answers there', async () => {
  assert.deepEqual(await opened('http://vikha-team.local/?signIn=late#plan'), {
    isMoving: true,
    probed: ['https://vikha-team.local/health'],
    went: ['https://vikha-team.local/?signIn=late#plan'],
    reports: [],
  });
});

void test('a copy that does not answer over https keeps the page where it is, and the failure is reported', async () => {
  assert.deepEqual(await opened('http://vikha-team.local:63300/', new TypeError('Failed to fetch')), {
    isMoving: false,
    probed: ['https://vikha-team.local:63300/health'],
    went: [],
    reports: [['Failed to fetch', { action: 'look for the copy over https' }]],
  });
});

void test('a page over https already, or on the machine itself, stays and asks nothing', async () => {
  const pages = await Promise.all(['https://vikha-team.local/', 'http://127.0.0.1:63300/'].map((href) => opened(href)));
  const stayed = { isMoving: false, probed: [], went: [], reports: [] };
  assert.deepEqual(pages, [stayed, stayed]);
});
