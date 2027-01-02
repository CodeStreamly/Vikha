// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A request at a workspace's address looks at that workspace alone when its person is in it: who is let in, who is
 * refused and whose the first workspace becomes, for every way a person is in one, and how many times the workspaces of
 * the whole copy were gone over for it.
 *
 * @remarks
 * Called without a socket over the copy in memory of `test/waiting.ts`: Acme, the copy's first, is Dana's and
 * Quillbrook, beside it, Nadia's, until a case says otherwise.
 */
import assert from 'node:assert/strict';
import { workspaceMember, type MemberState } from '@vikha/domain';
import { test, vi } from 'vitest';
import type { SignedIn } from '../../src/application/signInPorts.ts';
import { nameEmail } from '../../src/domain/enteredNames.ts';
import type { WorkspaceSettings } from '../../src/domain/workspace.ts';
import { namedOver } from '../../src/served.ts';
import { signInLine } from '../../src/interface/signInCookies.ts';
import { reachOf } from '../../src/interface/wideCookies.ts';
import { cameByName, openEntered } from '../entering.ts';
import { makeEmail } from '../factories.ts';
import { ACME, enterAt, HOME, QUILLBROOK, said, type HostBrowser } from '../hostBrowser.ts';
import type { NamedMemoryCopy } from '../naming.ts';
import { openDatabase } from '../servingEmpty.ts';
import { carded, heldAs, madeMember, makeOmar, NET, ownersIn, waitingCopy } from '../waiting.ts';

/** The copy these tests ask. */
type Copy = Awaited<ReturnType<typeof waitingCopy>>;

/** Acme's and Quillbrook's addresses on a server. */
const [ACME_NET, QUILLBROOK_NET] = ['https://acme.vikha.acme.example', 'https://quillbrook.vikha.acme.example'];

/** Omar's address, and the owners as they are unless a request makes another. */
const OMAR = makeEmail('omar');
const OWNERS = [
  ['Acme', makeEmail()],
  ['Quillbrook', makeEmail('nadia')],
];

/** Quillbrook with these settings beside its own, before anybody opened it. */
function quillbrookWith({ first }: NamedMemoryCopy, settings: Partial<WorkspaceSettings>): void {
  const { beside } = first.store;
  const [held] = beside;
  assert.ok(held !== undefined);
  beside[0] = { ...held, settings: { ...held.settings, ...settings } };
}

/** The address's row in Quillbrook in this state. */
async function rowIn({ first }: NamedMemoryCopy, email: string, state: MemberState): Promise<void> {
  const member = workspaceMember({ email, person: null, role: 'member', state });
  await first.members.keep('quill-1', { member, by: makeEmail('nadia'), note: '' });
}

/** A team that names Omar by his address. */
const OMARS_TEAM = { team: { person: [{ name: 'Omar', account: 'dev-2', email: OMAR }] } };

/** Acme owned by nobody yet, Omar's card with his address on its team. */
async function ownerless(copy: Copy): Promise<void> {
  await carded(copy, 'dev-2');
  const entry = { by: makeEmail(), comment: '', summary: 'No owner' };
  await copy.named.first.copy.edit((held) => {
    const settings = { ...held.settings };
    delete settings.owner;
    return { ...held, settings };
  }, entry);
}

/** What a request answered: its status, its reason if it gave one, and whose each workspace is after it. */
type Answered = readonly [status: number, reason: string | null, owners: unknown];

/** The request sent, what it answered, and how many times the workspaces of the whole copy were gone over for it. */
async function asked(
  named: NamedMemoryCopy,
  browser: HostBrowser,
  origin: string,
): Promise<{ readonly answer: Answered; readonly overAll: number }> {
  const before = named.belonging.sought.length;
  const got = await browser.ask(`${origin}/api/workspace/problems`);
  const overAll = named.belonging.sought.length - before;
  return { answer: [got.status, said(got).reason ?? null, ownersIn({ named })], overAll };
}

/** A way Omar's account is in a workspace or not, where it asks, and what it is told. */
interface Way {
  readonly who: string;
  readonly at: string;
  readonly account?: SignedIn;
  readonly set: (copy: Copy) => Promise<void> | void;
  readonly told: Answered;
  /** How many times the workspaces of the whole copy are gone over. */
  readonly overAll: number;
}

/** Answered, with the owners as they were. */
const LET_IN: Answered = [200, null, OWNERS];

/** Omar's account at Quillbrook's address, let in with no other workspace looked at, unless the case says otherwise. */
function makeWay(over: Pick<Way, 'who' | 'set'> & Partial<Way>): Way {
  return { at: QUILLBROOK_NET, told: LET_IN, overAll: 0, ...over };
}

/** Quillbrook with these settings beside its own, as a case has it. */
function having(settings: Partial<WorkspaceSettings>): Way['set'] {
  return ({ named }) => {
    quillbrookWith(named, settings);
  };
}

/** Quillbrook's team naming Omar, and his row there in this state. */
function onTeamAs(state: MemberState): Way['set'] {
  return async ({ named }) => {
    quillbrookWith(named, OMARS_TEAM);
    await rowIn(named, OMAR, state);
  };
}

/** Omar a member of Quillbrook. */
const memberThere: Way['set'] = (copy) => madeMember(copy, 'quill-1');

/** Refused as nobody, and Acme become Omar's. */
const [NOBODY, HIS_NOW]: readonly [Answered, Answered] = [
  [401, null, OWNERS],
  [200, null, [['Acme', OMAR], OWNERS[1]]],
];

const WAYS: readonly Way[] = [
  makeWay({ who: 'an active member', set: memberThere }),
  makeWay({
    who: 'the owner by their address',
    set: having({ owner: OMAR }),
    told: [200, null, [OWNERS[0], ['Quillbrook', OMAR]]],
  }),
  makeWay({
    who: 'the owner by their account',
    set: having({ owner: nameEmail('Omar'), ownerAccount: OMAR }),
    told: [200, null, [OWNERS[0], ['Quillbrook', nameEmail('Omar')]]],
  }),
  makeWay({ who: 'one the team alone names', set: having(OMARS_TEAM) }),
  makeWay({ who: 'one who left, still on the team', set: onTeamAs('left'), told: NOBODY, overAll: 1 }),
  makeWay({ who: 'one invited and not in yet, on the team', set: onTeamAs('invited'), told: NOBODY, overAll: 1 }),
  makeWay({
    who: 'one of another workspace',
    set: (copy) => madeMember(copy),
    told: [403, 'not-a-member', OWNERS],
    overAll: 2,
  }),
  makeWay({ who: 'one of no workspace', set: () => undefined, told: NOBODY, overAll: 1 }),
  makeWay({
    who: 'a member whose address nobody vouches for',
    set: memberThere,
    account: makeOmar({ emailVerified: false }),
    told: NOBODY,
  }),
  makeWay({
    who: 'a member who signed in by a way the copy does not offer',
    set: memberThere,
    account: makeOmar({ ways: ['email'] }),
    told: NOBODY,
  }),
  makeWay({
    who: 'the first in of the first workspace’s team, who becomes its owner',
    set: ownerless,
    at: ACME_NET,
    told: HIS_NOW,
  }),
  makeWay({
    who: 'the same person at the address of another workspace of theirs, the first theirs too',
    set: async (copy) => {
      await ownerless(copy);
      await memberThere(copy);
    },
    told: HIS_NOW,
  }),
  makeWay({
    who: 'a member at the copy’s own address, which is no workspace’s',
    set: memberThere,
    at: NET,
    overAll: 2,
  }),
];

/** The copy as the case has it, asked at its address by Omar's account, signed in at every address of the copy. */
async function askedBy({ at, account = makeOmar(), set }: Way): ReturnType<typeof asked> {
  const copy = await waitingCopy();
  await set(copy);
  const { hostname } = new URL(NET);
  const line = signInLine(heldAs(copy, account, { entered: [] }));
  copy.browser.keep(hostname, [line.replace(/^vikha_in_/u, 'vikha_on_') + reachOf(hostname)]);
  return asked(copy.named, copy.browser, at);
}

test.each(WAYS)('$who is answered by what they are there', async (way) => {
  assert.deepEqual((await askedBy(way)).answer, way.told);
});

test.each(WAYS)('$who: the whole copy is gone over $overAll times', async (way) => {
  assert.equal((await askedBy(way)).overAll, way.overAll);
});

/** A copy on its own machine, Ola entered by her name at Quillbrook's address, in it this way. */
async function olaAt(set: (named: NamedMemoryCopy) => Promise<void> | void): ReturnType<typeof asked> {
  const { named, browser } = await waitingCopy({ on: 'machine' });
  await set(named);
  await enterAt(browser, QUILLBROOK);
  return asked(named, browser, QUILLBROOK);
}

test('a name in the workspace, by its row or given back to its owner, is let in with the whole copy never gone over', async () => {
  const member = await olaAt((named) => rowIn(named, nameEmail('Ola'), 'active'));
  const owner = await olaAt((named) => {
    quillbrookWith(named, { ownerName: nameEmail('Ola') });
  });
  assert.deepEqual(
    [member, owner],
    [
      { answer: LET_IN, overAll: 0 },
      { answer: LET_IN, overAll: 0 },
    ],
  );
});

test('the copy as the server makes it asks the workspace at the address first, and answers no for one of none', async () => {
  const copy = await waitingCopy();
  const { named } = copy;
  await madeMember(copy);
  const { belongs, isIn } = namedOver(
    openDatabase(() => undefined),
    named.workspaces,
  );
  const there = [await belongs(makeEmail('nadia'), 'quill-1'), await isIn('quill-1', makeEmail('nadia'))];
  const overAll = named.belonging.sought.length;
  const elsewhere = [await isIn('quill-1', OMAR), await belongs(OMAR, 'quill-1'), await belongs(makeEmail('zora'))];
  assert.deepEqual([there, overAll, elsewhere], [[true, true], 0, [false, true, false]]);
});

test('a name whose place in the workspace ended is refused there, and one of another workspace too', async () => {
  const { named, browser } = await waitingCopy({ on: 'machine' });
  await rowIn(named, nameEmail('Ola'), 'active');
  await enterAt(browser, QUILLBROOK);
  const elsewhere = (await asked(named, browser, ACME)).answer;
  await rowIn(named, nameEmail('Ola'), 'left');
  const left = (await asked(named, browser, QUILLBROOK)).answer;
  assert.deepEqual(
    [elsewhere, left],
    [
      [403, 'not-a-member', OWNERS],
      [401, null, OWNERS],
    ],
  );
});

test('a name in a workspace entered by its owner’s account alone is nobody at its address and at the copy’s own', async () => {
  const copy = await openEntered();
  const browser = await cameByName(copy, HOME, 'Omar');
  const at = [await browser.ask(`${ACME}/api/workspace/problems`), await browser.ask(`${HOME}/api/workspace/problems`)];
  assert.deepEqual(
    at.map(({ status }) => status),
    [401, 401],
  );
});

test('asked about such a workspace alone, a name is in it only once names open it again, and the account always', async () => {
  const { named, now } = await openEntered();
  const { workspaces } = named;
  const omar = nameEmail('Omar');
  const isIn = async (): Promise<boolean[]> => [
    await workspaces.isIn('workspace-1', omar),
    await workspaces.belongs(omar, 'workspace-1'),
    await workspaces.isIn('workspace-1', makeEmail('ola')),
  ];
  const shut = await isIn();
  now.audience = null;
  assert.deepEqual(
    [shut, await isIn()],
    [
      [false, false, true],
      [true, true, true],
    ],
  );
});

test('asked about one workspace alone, an account is in it by its row, and that workspace is not opened for it', async () => {
  const { workspaces } = (await openEntered()).named;
  const opened = vi.spyOn(workspaces, 'memberIn');
  assert.equal(await workspaces.isIn('workspace-1', makeEmail('ola')), true);
  assert.equal(opened.mock.calls.length, 0);
  assert.equal(await workspaces.isIn('workspace-1', nameEmail('Omar')), false);
  assert.equal(opened.mock.calls.length, 1);
});
