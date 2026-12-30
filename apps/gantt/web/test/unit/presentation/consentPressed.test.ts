// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The consent window as a person sees and presses it: the vendored ClientConsent over the page's own use cases, from the
 * server's answer to what is sent back.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as React from 'react';
import {
  allowClient,
  ChoiceChangedError,
  ClientGoneError,
  openConsent,
  withChoice,
  type ConsentAsk,
} from '../../../src/application/consent.ts';
import type { AwayChoice } from '../../../src/application/awayChoice.ts';
import { mountConsent } from '../../../src/presentation/consent.ts';
import { fakeAway, fakeConsent, makeAway, makeConsentAsk, makePlace, placesSaid } from '../../connecting.ts';
import { openDesignSystem } from '../../designSystem.ts';
import { reporter } from '../../fixtures.ts';
import { makeAddress } from '../../mounting.ts';
import { makePressedPage, stretchBrowser } from '../../pressing.ts';
import { fakeSession, makeSignedInPerson } from '../../signingIn.ts';

const design = await openDesignSystem();
const REQUEST = '?client_id=client-1&state=state-1';

/** What the server does with an Allow, what a sign-in left behind, and the workspace open: Acme unless told otherwise. */
interface Setup {
  readonly open?: string | null;
  readonly answered?: string | Error;
  readonly away?: AwayChoice | null;
}

/** A page that goes nowhere, and asks nobody to sign in first. */
function makeGoing() {
  return { askToSignIn: () => undefined, go: () => undefined };
}

/** The window over these workspaces pressed by Dana; what was sent and left behind is kept. */
async function openWindow(workspaces: ConsentAsk['workspaces'], setup: Setup = {}) {
  const { answered, away = null, open = 'acme-1' } = setup;
  const page = await makePressedPage(design);
  stretchBrowser();
  const server = fakeConsent(makeConsentAsk({ workspaces, workspace: open }), answered);
  const left: AwayChoice[] = [];
  const session = fakeSession({ person: makeSignedInPerson(), ways: ['google'], names: [] });
  const ports = { ...makeGoing(), server, reporter: reporter(), session };
  const document = { getElementById: (id: string) => ({ id }), documentElement: { setAttribute: () => undefined } };
  const look = { document, matchMedia: () => ({ matches: false }), React, Vikha: design };
  const search = away === null ? REQUEST : `${REQUEST}&came=1`;
  const address = makeAddress([], { pathname: '/connect', search });
  await page.settled(() =>
    mountConsent({
      window: { ...look, ...address, ReactDOM: { createRoot: () => ({ render: page.draw }) } },
      ...{
        open: async (request, at) => {
          const opened = await openConsent(ports, request);
          return opened && withChoice(opened, fakeAway(away), at);
        },
        allow: (request, choice) => allowClient(ports, request, choice),
      },
      cancel: () => Promise.resolve(),
      signIn: (_way, choice) => left.push(choice),
    }),
  );
  const sent = (): string[] => server.answers.map((one) => ('workspaces' in one ? placesSaid(one.workspaces) : ''));
  return { page, sent, left };
}

/** Acme, open; Lumen Works, where Dana is a member; Northwind, whose sign-in is over. */
function makeThree(): ConsentAsk['workspaces'] {
  return [
    makePlace(),
    makePlace({ id: 'lumen-1', name: 'Lumen Works', role: 'member', email: 'dana@lumen.example' }),
    makePlace({ id: 'north-1', name: 'Northwind', email: 'omar@north.example', person: 'Omar', expired: true }),
  ];
}

void test('AC1: every workspace is listed with who is entered and their role, the open one ticked first and to read only', async () => {
  const { page, sent } = await openWindow(makeThree());
  assert.deepEqual(page.boxes(), ['All', 'Acme*', 'Lumen Works']);
  const words = page.words();
  assert.match(words, /Acme.*dana@acme\.example.*Owner.*Lumen Works.*dana@lumen\.example.*Member.*Northwind/u);
  assert.match(words, /omar@north\.example/u);
  await page.press('Allow');
  assert.deepEqual(sent(), ['[acme-1 read]']);
  await page.leave();
});

void test('AC1: one, several or all are ticked, one ticked anew to read only, each with its own rights', async () => {
  const { page, sent } = await openWindow(makeThree());
  await page.press('Read and record', 'What it may do in Acme');
  await page.tick('All');
  assert.deepEqual(page.boxes(), ['All*', 'Acme*', 'Lumen Works*']);
  await page.press('Allow');
  assert.deepEqual(sent(), ['[acme-1 propose, lumen-1 read]']);
  await page.leave();
});

void test('AC1: «Sign in» of a workspace, or of another, leaves with everything chosen', async () => {
  const { page, left } = await openWindow(makeThree());
  await page.tick('Lumen Works');
  await page.press('Read and record', 'What it may do in Lumen Works');
  await page.press('Sign in: Northwind');
  assert.deepEqual(
    left.map(({ asked, live, chosen }) => [asked, live, placesSaid(chosen)]),
    [['north-1', ['acme-1', 'lumen-1'], '[acme-1 read, lumen-1 propose, north-1 read]']],
  );
  await page.leave();
  const other = await openWindow(makeThree());
  await other.page.press('Sign in to another workspace');
  assert.deepEqual([other.left[0]?.asked, other.left[0]?.chosen], [null, [{ id: 'acme-1', rights: 'read' }]]);
  await other.page.leave();
});

void test('AC1: the way back leads to the workspace that was open, or to none where none was', async () => {
  const [acme, none] = [await openWindow(makeThree()), await openWindow(makeThree(), { open: null })];
  await acme.page.press('Sign in to another workspace');
  await acme.page.leave();
  await none.page.press('Sign in to another workspace');
  await none.page.leave();
  assert.deepEqual([acme.left[0]?.workspace, none.left[0]?.workspace], ['acme-1', null]);
});

/** What Dana had chosen as she left to sign in to Northwind. */
function makeLeft(): AwayChoice {
  const chosen = [
    { id: 'lumen-1', rights: 'propose' as const },
    { id: 'north-1', rights: 'read' as const },
  ];
  const at = { page: `/connect${REQUEST}`, client: null, asked: 'north-1' };
  return makeAway({ ...at, live: ['acme-1', 'lumen-1'], chosen });
}

void test('AC1: back from the sign-in everything chosen is there with the workspace signed in to, which is said', async () => {
  const rows = makeThree().map((row) => ({ ...row, expired: false }));
  const { page, sent } = await openWindow(rows, { away: makeLeft() });
  assert.deepEqual(page.boxes(), ['All', 'Acme', 'Lumen Works*', 'Northwind*']);
  assert.match(page.words(), /Added to the choice: Northwind/u);
  await page.press('Allow');
  assert.deepEqual(sent(), ['[lumen-1 propose, north-1 read]']);
  await page.leave();
});

void test('AC1: back with nobody signed in there, the row says so, and the rest of the choice stands', async () => {
  const { page, sent } = await openWindow(makeThree(), { away: makeLeft() });
  assert.deepEqual(page.boxes(), ['All', 'Acme', 'Lumen Works*']);
  assert.match(page.words(), /Nobody signed in here/u);
  await page.press('Allow');
  assert.deepEqual(sent(), ['[lumen-1 propose]']);
  await page.leave();
});

void test('AC1: a person with one workspace sees no box, and Allow sends that one to read only', async () => {
  const { page, sent } = await openWindow([makePlace()]);
  assert.deepEqual(page.boxes(), []);
  assert.match(page.words(), /Signed in as.*dana@acme\.example.*Workspace.*Acme.*Read only.*Read and record/u);
  await page.press('Allow');
  assert.deepEqual(sent(), ['[acme-1 read]']);
  assert.match(page.words(), /Done: go back to Acme Agent/u);
  await page.leave();
});

void test('AC2: when a workspace is not theirs any more the list changes, and it is asked again with what still holds', async () => {
  const fresh = [makePlace({ expired: true }), ...makeThree().slice(1)];
  const { page, sent } = await openWindow(makeThree(), {
    answered: new ChoiceChangedError('The workspaces changed', fresh),
  });
  await page.tick('Lumen Works');
  await page.press('Allow');
  assert.match(page.words(), /The list has changed: check your choice and allow again/u);
  assert.deepEqual(page.boxes(), ['Lumen Works*']);
  await page.press('Allow');
  assert.deepEqual(sent(), ['[acme-1 read, lumen-1 read]', '[lumen-1 read]']);
  await page.leave();
});

void test('AC2: with nothing ticked nothing is sent, and it is said', async () => {
  const { page, sent } = await openWindow(makeThree());
  await page.tick('Acme');
  await page.press('Allow');
  assert.deepEqual([sent(), page.words().includes('Choose at least one workspace')], [[], true]);
  await page.leave();
});

void test('AC5: signing in again shows the present choice ticked, and one unticked is said to be disconnected and is left out', async () => {
  const rows = [
    makePlace({ rights: 'propose' }),
    makePlace({ id: 'lumen-1', name: 'Lumen Works', rights: 'read' }),
    makePlace({ id: 'north-1', name: 'Northwind' }),
  ];
  const { page, sent } = await openWindow(rows);
  assert.deepEqual(page.boxes(), ['All', 'Acme*', 'Lumen Works*', 'Northwind']);
  await page.tick('Lumen Works');
  assert.match(page.words(), /It will be disconnected here/u);
  await page.press('Allow');
  assert.deepEqual(sent(), ['[acme-1 propose]']);
  await page.leave();
});

void test('AC5: a workspace closed for the person’s role stays with the rights it has, one signed out is not sent', async () => {
  const rows = [
    makePlace(),
    makePlace({ id: 'lumen-1', name: 'Lumen Works', role: 'client', off: 'role', rights: 'read' }),
    makePlace({ id: 'north-1', name: 'Northwind', rights: 'read', expired: true }),
  ];
  const { page, sent } = await openWindow(rows);
  assert.deepEqual(page.boxes(), ['Acme']);
  assert.match(page.words(), /You are a client here.*Stays: read only/u);
  await page.tick('Acme');
  await page.press('Allow');
  assert.deepEqual(sent(), ['[acme-1 read, lumen-1 read]']);
  await page.leave();
});

void test('AC7: a workspace made later is not ticked on signing in again, and the window says it is not added by itself', async () => {
  const later = makePlace({ id: 'later-1', name: 'Northwind' });
  const { page, sent } = await openWindow([makePlace({ rights: 'read' }), later]);
  assert.deepEqual(page.boxes(), ['Acme*', 'Northwind']);
  assert.match(page.words(), /A workspace made later is not added by itself/u);
  await page.press('Allow');
  assert.deepEqual(sent(), ['[acme-1 read]']);
  await page.leave();
});

void test('a client gone while the window was open is told to connect again', async () => {
  const { page } = await openWindow([makePlace()], { answered: new ClientGoneError('This client is not registered') });
  await page.press('Allow');
  assert.match(page.words(), /This request is no longer valid.*connect Vikha again/u);
  await page.leave();
});
