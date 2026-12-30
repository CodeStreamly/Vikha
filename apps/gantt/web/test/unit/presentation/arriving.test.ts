// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The screen a person arrives at, by who they are and what the copy offers, and what becomes of the reason a sign-in
 * came back with.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PageSession } from '../../../src/application/session.ts';
import { arrive } from '../../../src/presentation/arriving.ts';
import { makeEmail } from '../../fixtures.ts';
import { CANCELLED, makeScreens, makeSignedInPerson } from '../../signingIn.ts';

/** The steps taken when somebody with this session opens the start with this query, or another page, and view. */
function arrivedAt(session: PageSession, view = '', pathname = '/'): string[] {
  const steps: string[] = [];
  const address = {
    location: Object.assign(new URL(`https://vikha.local${pathname}${view}`), {
      assign: (url: string) => steps.push(`go ${url}`),
    }),
    history: { replaceState: (_state: null, unused: string, url: string) => steps.push(`rewrite ${unused}${url}`) },
  };
  arrive(address, session, makeScreens(steps));
  return steps;
}

/** The steps taken at this query by a person who is in, by nobody where an account signs in, and where nothing does. */
function eachArrivedAt(search: string): string[][] {
  return [
    arrivedAt({ person: makeSignedInPerson(), ways: ['google', 'name'], names: [] }, search),
    arrivedAt({ person: null, ways: ['google'], names: [] }, search),
    arrivedAt({ person: null, ways: [], names: [] }, search),
  ];
}

/** The query a refused sign-in comes back to the start with. */
const REFUSED = `?${CANCELLED}`;

void test('nobody is asked for a name on their own machine, to sign in on the internet; a person gets the copy', () => {
  assert.deepEqual(
    [
      arrivedAt({ person: null, ways: ['google', 'name'], names: ['Omar'] }),
      arrivedAt({ person: null, ways: ['google'], names: [] }),
      arrivedAt({ person: makeSignedInPerson(), ways: ['google', 'name'], names: [] }),
      arrivedAt({ person: null, ways: [], names: [] }),
    ],
    [['name Omar'], ['sign in'], ['open for Dana Reyes'], ['open for nobody']],
  );
});

void test('#453: a person in whose sign-in from the switcher was refused is told why once, as the copy opens', () => {
  const session = { person: makeSignedInPerson(), ways: ['google', 'name'], names: [] };
  assert.deepEqual(arrivedAt(session, REFUSED), [
    'rewrite /',
    'open for Dana Reyes, saying The person cancelled (cancelled)',
  ]);
});

void test('a screen that shows the reason is left to take it out of the address itself', () => {
  assert.deepEqual(
    [
      arrivedAt({ person: null, ways: ['google', 'name'], names: ['Omar'] }, REFUSED),
      arrivedAt({ person: null, ways: ['google'], names: [] }, REFUSED),
    ],
    [['name Omar'], ['sign in']],
  );
});

void test('#386: a person who is in gets the steps of making a workspace at their address; nobody else does', () => {
  const [steps, ways] = ['?new=workspace', ['google', 'name']];
  assert.deepEqual(
    [
      arrivedAt({ person: makeSignedInPerson(), ways, names: [] }, steps),
      arrivedAt({ person: null, ways, names: ['Omar'] }, steps),
      arrivedAt({ person: null, ways: [], names: [] }, steps),
    ],
    [['new workspace for Dana Reyes'], ['name Omar'], ['open for nobody']],
  );
});

void test('whoever is not the copy’s owner gets its start in place of the steps, at its address', () => {
  const session: PageSession = { person: makeSignedInPerson(), ways: ['google'], names: [], isCopyOwner: false };
  assert.deepEqual(
    [arrivedAt(session, '?new=workspace'), arrivedAt(session, '?new=person'), arrivedAt(session, '?pick=workspace')],
    [['rewrite /', 'open for Dana Reyes'], ['first visit of Dana Reyes'], ['workspaces of Dana Reyes']],
  );
});

void test('#394 AC7: whoever makes workspaces in a copy not their own gets the steps', () => {
  const session: PageSession = { person: makeSignedInPerson(), ways: ['google'], names: [], isCopyOwner: false };
  const steps = arrivedAt({ ...session, canMakeWorkspaces: true }, '?new=workspace');
  assert.deepEqual(steps, ['new workspace for Dana Reyes']);
});

void test('a sign-in refused on the way to the steps is told at the start they lead to', () => {
  const session: PageSession = { person: makeSignedInPerson(), ways: ['google'], names: [], isCopyOwner: false };
  const steps = arrivedAt(session, `${REFUSED}&new=workspace`);
  assert.deepEqual(steps.slice(-2), ['rewrite /', 'open for Dana Reyes, saying The person cancelled (cancelled)']);
});

void test('#393 AC1: a person who just joined is asked how their teammates see them, and nobody else is', () => {
  const steps = [['first visit of Dana Reyes'], ['sign in'], ['open for nobody']];
  assert.deepEqual(eachArrivedAt('?new=person'), steps);
});

void test('#388 AC1: a person who is in gets the list of their workspaces at its address, and nobody else does', () => {
  const steps = [['workspaces of Dana Reyes'], ['sign in'], ['open for nobody']];
  assert.deepEqual(eachArrivedAt('?pick=workspace'), steps);
});

void test('#388 AC4: somebody in no workspace gets the page of those in none, before any screen to sign in', () => {
  const waiting = { name: 'Omar', email: makeEmail('omar'), canAdd: true };
  const inNone: PageSession = { person: null, ways: ['google', 'name'], names: ['Ola'], waiting };
  assert.deepEqual(
    [arrivedAt(inNone), arrivedAt(inNone, '?new=workspace'), arrivedAt(inNone, '', '/invite')],
    [['in no workspace: Omar'], ['in no workspace: Omar'], ['invitation for nobody']],
  );
});

void test('#766 AC1, AC2: a page at the copy’s own address goes on, as it was asked for, to where the server leads it', () => {
  const lead = 'https://acme.vikha.local';
  const ways = ['google', 'name'];
  assert.deepEqual(
    [
      arrivedAt({ person: makeSignedInPerson(), ways, names: [], lead }, '#/tasks?space=mine'),
      arrivedAt({ person: makeSignedInPerson(), ways, names: [], lead }, '?new=workspace'),
      arrivedAt({ person: null, ways, names: ['Omar'], lead }, REFUSED),
    ],
    [
      ['on to https://acme.vikha.local/#/tasks?space=mine'],
      ['on to https://acme.vikha.local/?new=workspace'],
      [`on to https://acme.vikha.local/${REFUSED}`],
    ],
  );
});

void test('#766: an invitation and the first visit to a workspace joined are shown where they were opened', () => {
  const session: PageSession = { person: makeSignedInPerson(), ways: [], names: [], lead: 'https://acme.vikha.local' };
  assert.deepEqual(
    [arrivedAt(session, '', '/invite'), arrivedAt(session, '?new=person')],
    [['invitation for Dana Reyes'], ['first visit of Dana Reyes']],
  );
});

void test('#766: a page is led only to an address under the copy’s own, never to its own again or to another site', () => {
  const led = ['https://vikha.local', 'https://acme.example'].map((lead) =>
    arrivedAt({ person: makeSignedInPerson(), ways: ['google'], names: [], lead }),
  );
  assert.deepEqual(led, [['open for Dana Reyes'], ['open for Dana Reyes']]);
});

void test("AC2: an invitation's page shows the invitation to whoever opens it, its address left for it to read", () => {
  assert.deepEqual(
    [
      arrivedAt({ person: null, ways: ['google', 'name'], names: ['Omar'] }, REFUSED, '/invite'),
      arrivedAt({ person: makeSignedInPerson(), ways: ['google'], names: [] }, REFUSED, '/invite'),
    ],
    [['invitation for nobody'], ['invitation for Dana Reyes']],
  );
});

void test('#385 AC5: an address no workspace has shows that there is none here, whatever page of it was opened', () => {
  const nowhere: PageSession = { person: null, ways: [], names: [], home: 'https://vikha.local' };
  assert.deepEqual(
    [arrivedAt(nowhere), arrivedAt(nowhere, '?new=workspace'), arrivedAt(nowhere, REFUSED, '/invite')],
    Array<string[]>(3).fill(['no workspace, home is https://vikha.local']),
  );
});

void test('#709: the steps opened at a workspace’s address are told the copy’s own, as the session said it', () => {
  const session = { person: makeSignedInPerson(), ways: ['google'], names: [], copyAddress: 'https://vikha.local' };
  assert.deepEqual(
    [arrivedAt(session, '?new=workspace'), arrivedAt(session)],
    [['new workspace for Dana Reyes of https://vikha.local'], ['open for Dana Reyes']],
  );
});
