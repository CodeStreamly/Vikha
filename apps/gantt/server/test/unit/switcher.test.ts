// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace switcher (#245): the rows a browser's sign-ins list, which sign-in opens a workspace, a new workspace
 * and whether its address is free, and a workspace entered with one sign-in only.
 *
 * @remarks
 * Dana entered Acme by name; Omar's Google account entered Lumen Works. The copy's workspaces are in memory, one person
 * in each, and nobody came into any until a test says so.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { enteredWith, WorkspaceSwitcher, type HeldSignIn } from '../../src/application/switcher.ts';
import { makeEmail } from '../factories.ts';
import { makeSignedIn } from '../signingIn.ts';
import { makeIcon } from '../workspaces.ts';
import {
  makeAskedWorkspace,
  makeEntered,
  makeHeldSignIn,
  makeKeptSignIn,
  makeMembership,
  makeNameWay,
  MemorySwitcherWorkspaces,
} from '../switching.ts';

/** Lumen Works as Omar entered it. */
const LUMEN = makeEntered({ id: 'lumen-1', name: 'Lumen Works' });

/** Omar's place in Lumen Works: a member. */
const IN_LUMEN = makeMembership({ ...LUMEN, address: 'lumen-works', role: 'member' });

/** Dana owns Acme and manages Quillbrook; Omar is a member of Lumen. */
function makeCopy(): MemorySwitcherWorkspaces {
  return new MemorySwitcherWorkspaces({
    [makeEmail('dana')]: [
      makeMembership(),
      makeMembership({ id: 'quill-1', name: 'Quillbrook', address: 'quill', role: 'manager' }),
    ],
    [makeEmail('omar')]: [IN_LUMEN],
  });
}

/** Dana by name with Acme, Omar by Google with Lumen. */
function makeBrowser(omarRanOut = false) {
  const omar = makeSignedIn({ id: 'person-2', email: makeEmail('omar'), name: 'Omar' });
  return [
    makeHeldSignIn({ email: null, name: 'Dana' }),
    makeHeldSignIn({ person: omarRanOut ? null : omar, email: makeEmail('omar'), entered: [LUMEN] }),
  ];
}

/** The switcher's row of Acme, which Dana entered by name and owns, not the one open; `over` changes some of it. */
function makeRow(over: Readonly<Record<string, unknown>> = {}): Record<string, unknown> {
  const said = { email: null, person: 'Dana', members: 1, lastIn: null };
  return { ...makeMembership(), ...said, current: false, expired: false, ...over };
}

test('AC1: two sign-ins list their workspaces, each with its name, the sign-in, the role there and the open one', async () => {
  const rows = await new WorkspaceSwitcher(makeCopy()).rows(makeBrowser(), 'lumen-1');
  assert.deepEqual(rows, [
    {
      id: 'acme-1',
      name: 'Acme',
      address: 'acme',
      logo: null,
      email: null,
      person: 'Dana',
      role: 'owner',
      members: 1,
      lastIn: null,
      current: false,
      expired: false,
    },
    makeRow({ ...IN_LUMEN, email: 'omar@acme.example', person: null, current: true }),
    makeRow({ id: 'quill-1', name: 'Quillbrook', address: 'quill', role: 'manager' }),
  ]);
});

test('AC3: a sign-in that ran out keeps its rows by the names they had, with no role, leading to signing in again', async () => {
  const rows = await new WorkspaceSwitcher(makeCopy()).rows(makeBrowser(true), 'lumen-1');
  assert.deepEqual(rows[1], {
    id: 'lumen-1',
    name: 'Lumen Works',
    address: null,
    logo: null,
    email: 'omar@acme.example',
    person: null,
    role: null,
    members: null,
    lastIn: null,
    current: true,
    expired: true,
  });
});

test('#388 AC1: a row says how many people its workspace holds and the day the person last came into it', async () => {
  const copy = makeCopy();
  copy.sizes.set('acme-1', 4);
  const switcher = new WorkspaceSwitcher(copy);
  await switcher.cameIn('acme-1', makeEmail('dana'));
  const rows = await switcher.rows(makeBrowser(true), null);
  assert.deepEqual(
    rows.map((row) => [row.id, row.members, row.lastIn]),
    [
      ['acme-1', 4, '2026-12-07'],
      ['lumen-1', null, null],
      ['quill-1', 1, null],
    ],
  );
});

test('#388 AC6: a row of a name carries the name entered and no address, a row of an account its address and no name', async () => {
  const rows = await new WorkspaceSwitcher(makeCopy()).rows(makeBrowser(), null);
  assert.deepEqual(
    rows.map((row) => [row.id, row.person, row.email]),
    [
      ['acme-1', 'Dana', null],
      ['lumen-1', null, 'omar@acme.example'],
      ['quill-1', 'Dana', null],
    ],
  );
});

test('a workspace its person no longer belongs to is not listed, nor named', async () => {
  const copy = makeCopy();
  copy.memberships.set(makeEmail('omar'), []);
  const rows = await new WorkspaceSwitcher(copy).rows(makeBrowser(), null);
  assert.deepEqual(
    rows.map((row) => row.id),
    ['acme-1', 'quill-1'],
  );
});

test('a workspace two sign-ins reach is listed once, under the sign-in that entered it', async () => {
  const copy = makeCopy();
  copy.memberships.set(makeEmail('omar'), [IN_LUMEN, makeMembership()]);
  const rows = await new WorkspaceSwitcher(copy).rows(makeBrowser(), null);
  assert.deepEqual(
    rows.map((row) => [row.id, row.email]),
    [
      ['acme-1', null],
      ['lumen-1', 'omar@acme.example'],
      ['quill-1', null],
    ],
  );
});

test.each([makeSignedIn(), null])('a workspace kept twice under a sign-in is one row (%#)', async (person) => {
  const held = [makeHeldSignIn({ person, entered: [makeEntered(), makeEntered({ name: 'Acme again' })] })];
  const [acme, other] = await new WorkspaceSwitcher(makeCopy()).rows(held, null);
  assert.deepEqual([acme?.name, other?.id === acme?.id], ['Acme', false]);
});

test('AC5: a workspace no live sign-in of the browser belongs to is entered by none', async () => {
  const switcher = new WorkspaceSwitcher(makeCopy());
  const entered = await Promise.all([
    switcher.enteredBy(makeBrowser(), 'gone-1'),
    switcher.enteredBy(makeBrowser(true), 'lumen-1'),
    switcher.enteredBy(makeBrowser(), 'lumen-1'),
    switcher.enteredBy(makeBrowser(), 'quill-1'),
  ]);
  assert.deepEqual(entered, [
    null,
    null,
    {
      at: 1,
      person: makeSignedIn({ id: 'person-2', email: makeEmail('omar'), name: 'Omar' }),
      workspace: { id: 'lumen-1', name: 'Lumen Works', address: 'lumen-works', logo: null, role: 'member' },
    },
    {
      at: 0,
      person: makeSignedIn(),
      workspace: { id: 'quill-1', name: 'Quillbrook', address: 'quill', logo: null, role: 'manager' },
    },
  ]);
});

test('AC5: a workspace entered with a sign-in whose person left it is not entered by another either', async () => {
  const copy = makeCopy();
  copy.memberships.set(makeEmail('omar'), [makeMembership()]);
  const browser = [makeHeldSignIn({ person: makeSignedIn({ email: makeEmail('zora') }) }), ...makeBrowser().slice(1)];
  assert.equal(await new WorkspaceSwitcher(copy).enteredBy(browser, 'acme-1'), null);
});

test('AC4: «Add» makes a workspace owned by the person as they asked for it', async () => {
  const copy = makeCopy();
  const asked = makeAskedWorkspace({ address: 'studio', start: 'example' });
  const made = await new WorkspaceSwitcher(copy).add(makeSignedIn(), asked);
  assert.deepEqual(
    [made, copy.made],
    [{ id: 'made-1', name: 'Studio', address: 'studio' }, [[makeEmail('dana'), asked]]],
  );
});

test('AC6: an address one of the workspaces has is not free, another is', async () => {
  const switcher = new WorkspaceSwitcher(makeCopy());
  assert.deepEqual([await switcher.isFree('quill'), await switcher.isFree('studio')], [false, true]);
});

test('a workspace entered with another sign-in moves to it, and a sign-in left with none is dropped', () => {
  const dana = makeKeptSignIn();
  const omar = makeKeptSignIn({ slot: 'n-omar', way: makeNameWay('Omar'), entered: [] });
  assert.deepEqual(enteredWith([dana], omar, makeEntered()), {
    kept: [{ ...omar, entered: [makeEntered()] }],
    dropped: ['n-dana'],
  });
});

test('a sign-in entering one more workspace keeps the others it entered, and another keeps the rest of its own', () => {
  const dana = makeKeptSignIn({ entered: [makeEntered(), LUMEN] });
  const omar = makeKeptSignIn({ slot: 'n-omar', way: makeNameWay('Omar'), entered: [] });
  const studio = makeEntered({ id: 'studio-1', name: 'Studio' });
  assert.deepEqual(
    [enteredWith([dana], omar, LUMEN), enteredWith([dana], dana, studio)],
    [
      {
        kept: [
          { ...omar, entered: [LUMEN] },
          { ...dana, entered: [makeEntered()] },
        ],
        dropped: [],
      },
      { kept: [{ ...dana, entered: [makeEntered(), LUMEN, studio] }], dropped: [] },
    ],
  );
});

test('a sign-in entering a workspace it has already keeps it in its place, by its name now, and entering none changes nothing', () => {
  const dana = makeKeptSignIn({ entered: [makeEntered(), LUMEN] });
  const renamed = makeEntered({ name: 'Acme Studio' });
  assert.deepEqual(
    [enteredWith([dana], dana, renamed), enteredWith([dana], { ...dana, entered: [] }, null)],
    [
      { kept: [{ ...dana, entered: [renamed, LUMEN] }], dropped: [] },
      { kept: [dana], dropped: [] },
    ],
  );
});

test('AC1: a workspace is listed once, under the first sign-in that entered it or, entered by none, reaches it', async () => {
  const copy = makeCopy();
  copy.memberships.set(makeEmail('omar'), [makeMembership({ id: 'quill-1', name: 'Quillbrook', role: 'member' })]);
  const entered = [makeHeldSignIn(), makeHeldSignIn({ email: makeEmail('again') })];
  const reached = makeBrowser().map((signIn) => ({ ...signIn, entered: [] }));
  const placed = async (browser: readonly HeldSignIn[]): Promise<string[]> =>
    (await new WorkspaceSwitcher(copy).rows(browser, null)).map((row) => `${row.id} ${String(row.email)}`);
  assert.deepEqual(
    [await placed(entered), await placed(reached)],
    [
      ['acme-1 dana@acme.example', 'quill-1 dana@acme.example'],
      ['acme-1 null', 'quill-1 null'],
    ],
  );
});

test('AC3: of a sign-in that ran out, only the open workspace is marked current', async () => {
  const studio = makeEntered({ id: 'studio-1', name: 'Studio' });
  const browser = [makeHeldSignIn({ person: null, email: null, entered: [LUMEN, studio] })];
  const rows = await new WorkspaceSwitcher(makeCopy()).rows(browser, 'lumen-1');
  assert.deepEqual(
    rows.map((row) => [row.id, row.current]),
    [
      ['lumen-1', true],
      ['studio-1', false],
    ],
  );
});

test('AC2: a workspace is opened through the sign-in that entered it among others, not the first member listed', async () => {
  const copy = makeCopy();
  copy.memberships.set(makeEmail('dana'), [makeMembership(), makeMembership({ ...LUMEN, role: 'manager' })]);
  const omar = makeSignedIn({ id: 'person-2', email: makeEmail('omar'), name: 'Omar' });
  const browser = [makeHeldSignIn(), makeHeldSignIn({ person: omar, entered: [makeEntered({ id: 'gone-1' }), LUMEN] })];
  assert.deepEqual(await new WorkspaceSwitcher(copy).enteredBy(browser, 'lumen-1'), {
    at: 1,
    person: omar,
    workspace: { id: 'lumen-1', name: 'Lumen Works', address: 'lumen-works', logo: null, role: 'member' },
  });
});

test('a sign-in entering a workspace nobody else holds leaves the other sign-ins as they are', () => {
  const dana = makeKeptSignIn();
  const omar = makeKeptSignIn({ slot: 'n-omar', way: makeNameWay('Omar'), entered: [] });
  assert.deepEqual(enteredWith([dana, omar], omar, LUMEN), { kept: [{ ...omar, entered: [LUMEN] }], dropped: [] });
});

test('#387 AC6: a workspace is listed with its icon, and with none once its sign-in ran out', async () => {
  const lumen = { ...IN_LUMEN, logo: makeIcon() };
  const rows = async (ranOut: boolean) =>
    new WorkspaceSwitcher(new MemorySwitcherWorkspaces({ [makeEmail('omar')]: [lumen] })).rows(
      makeBrowser(ranOut),
      null,
    );
  const icons = [await rows(false), await rows(true)].map((listed) => listed.find((row) => row.id === 'lumen-1')?.logo);
  assert.deepEqual(icons, [makeIcon(), null]);
});
