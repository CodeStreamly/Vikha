// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The copy's workspaces as the server holds them (#245): the copy's first, Quillbrook opened beside it on the first
 * request that names it, and the workspace a person's request is served from.
 */
import assert from 'node:assert/strict';
import { workspaceMember } from '@vikha/domain';
import { test } from 'vitest';
import { CopyWorkspaces } from '../../src/application/copyWorkspaces.ts';
import type { Belonging } from '../../src/application/workspacePorts.ts';
import type { CopyWorkspace } from '../../src/application/workspace.ts';
import { TeamAccess } from '../../src/application/teamAccess.ts';
import type { Workspace } from '../../src/domain/workspace.ts';
import { makeEmail } from '../factories.ts';
import { makeKeptWorkspace, makeNewcomer, MemoryMembers, openCopy, openKeptCopy } from '../copying.ts';
import { MemoryWorkspaces } from '../memoryWorkspaces.ts';
import { openNamedCopy } from '../naming.ts';
import { makeAsked } from '../switching.ts';

/** Quillbrook, kept beside the copy's first, owned by Nadia, with the fixtures' team (Dana on it, by her email). */
function makeQuillbrook(): Workspace {
  const kept = makeKeptWorkspace({ name: 'Quillbrook' });
  return {
    ...kept,
    id: 'quillbrook-1',
    address: 'quillbrook',
    settings: { ...kept.settings, owner: makeEmail('nadia') },
  };
}

/** Each person's own first workspace, by email. */
class FakeBelonging implements Belonging {
  readonly #firsts: ReadonlyMap<string, string>;

  /** Over these first workspaces. */
  constructor(firsts: ReadonlyMap<string, string>) {
    this.#firsts = firsts;
  }

  /** The person's own first workspace. */
  firstOf(email: string): Promise<string | null> {
    return Promise.resolve(this.#firsts.get(email) ?? null);
  }

  /** The person's own first workspace, the only one they belong to here. */
  async allOf(email: string): Promise<string[]> {
    const first = await this.firstOf(email);
    return first === null ? [] : [first];
  }
}

/** Quillbrook's rows: Omar a manager in it, Zora invited and not in yet. */
async function makeQuillbrookRows(): Promise<MemoryMembers> {
  const rows = new MemoryMembers();
  const by = makeEmail('nadia');
  const omar = workspaceMember({ email: makeEmail('omar'), person: null, role: 'manager' });
  const zora = workspaceMember({ email: makeEmail('zora'), person: null, role: 'manager', state: 'invited' });
  await rows.keep('quillbrook-1', { member: omar, by, note: '' });
  await rows.keep('quillbrook-1', { member: zora, by, note: '' });
  return rows;
}

/**
 * The copy's workspaces over the kept first and Quillbrook, and how many opens.
 *
 * @remarks
 * Dana is on both teams, her own first the copy's first; Omar is in Quillbrook only, his own first; Zora is invited
 * to Quillbrook and not in yet.
 */
async function makeCopy(
  failing = 0,
  first?: CopyWorkspace,
): Promise<{ readonly workspaces: CopyWorkspaces; readonly opens: () => number; readonly store: MemoryWorkspaces }> {
  const held = first ?? (await openKeptCopy()).copy;
  const firsts = new Map([
    [makeEmail('dana'), 'workspace-1'],
    [makeEmail('omar'), 'quillbrook-1'],
  ]);
  const rows = await makeQuillbrookRows();
  let [opens, failures] = [0, failing];
  const open = async (workspace: Workspace | null): Promise<CopyWorkspace> => {
    opens += 1;
    if (failures > 0) {
      failures -= 1;
      throw new Error('the parts could not be made');
    }
    return (await openCopy(new MemoryWorkspaces(workspace))).copy;
  };
  const memberOf = (held: CopyWorkspace, email: string) => new TeamAccess(held, rows).memberOf(email);
  const store = new MemoryWorkspaces(makeQuillbrook());
  const workspaces = new CopyWorkspaces(held, { store, belonging: new FakeBelonging(firsts), open, memberOf });
  return { workspaces, opens: () => opens, store };
}

/** The name of the workspace a copy's workspace holds. */
function nameOf(workspace: CopyWorkspace | null): string | null {
  return workspace?.held()?.name ?? null;
}

test('AC2: a person on the team of the workspace their request asks for is served from it, with no row', async () => {
  const { workspaces } = await makeCopy();
  const [asked, none] = [
    await workspaces.forPerson(makeEmail('dana'), 'quillbrook-1'),
    await workspaces.forPerson(makeEmail('dana'), null),
  ];
  assert.deepEqual([nameOf(asked), nameOf(none)], ['Quillbrook', 'Acme']);
});

test("AC5: a request asking for a workspace its person is not in is served the person's own, never that one", async () => {
  const { workspaces } = await makeCopy();
  const served = [
    await workspaces.forPerson(makeEmail('omar'), 'workspace-1'),
    await workspaces.forPerson(makeEmail('pat'), 'quillbrook-1'),
    await workspaces.forPerson(makeEmail('omar'), 'not-a-workspace'),
  ];
  assert.deepEqual(served.map(nameOf), ['Acme', 'Acme', 'Quillbrook']);
});

test('AC5: a person invited to the workspace their request asks for, and not in yet, is served the copy’s first', async () => {
  const { workspaces } = await makeCopy();
  assert.equal(nameOf(await workspaces.forPerson(makeEmail('zora'), 'quillbrook-1')), 'Acme');
});

test('a workspace beside the first is opened once, however many requests name it, and the first is never opened', async () => {
  const { workspaces, opens } = await makeCopy();
  const both = await Promise.all([workspaces.of('quillbrook-1'), workspaces.of('quillbrook-1')]);
  const first = await workspaces.of('workspace-1');
  assert.deepEqual([both[0] === both[1], opens(), first === workspaces.first()], [true, 1, true]);
});

test('a workspace the copy does not have is none, and a person who belongs to it is served their next one', async () => {
  const { workspaces } = await makeCopy();
  const theirs = new FakeBelonging(new Map([[makeEmail('dana'), 'gone-1']]));
  const store = new MemoryWorkspaces(makeQuillbrook());
  const first = workspaces.first();
  const memberOf = () => Promise.resolve(null);
  const gone = new CopyWorkspaces(first, { store, belonging: theirs, open: () => Promise.resolve(first), memberOf });
  assert.deepEqual(
    [await workspaces.of('gone-1'), nameOf(await gone.forPerson(makeEmail('dana'), 'gone-1'))],
    [null, 'Acme'],
  );
});

test('a workspace that failed to open is opened again by the next request that names it', async () => {
  const { workspaces, opens } = await makeCopy(1);
  await assert.rejects(workspaces.of('quillbrook-1'), /the parts could not be made/u);
  const again = await workspaces.of('quillbrook-1');
  assert.deepEqual([nameOf(again), opens()], ['Quillbrook', 2]);
});

test('a workspace beside the first that was deleted is none from then on', async () => {
  const { workspaces } = await makeCopy();
  const quillbrook = await workspaces.of('quillbrook-1');
  await quillbrook?.remove({ by: { email: makeEmail('nadia') }, name: 'Quillbrook' });
  assert.equal(await workspaces.of('quillbrook-1'), null);
});

test('requests that joined a failed opening all fail, and the next one opens the workspace once more', async () => {
  const { workspaces, opens } = await makeCopy(1);
  const joined = await Promise.allSettled([workspaces.of('quillbrook-1'), workspaces.of('quillbrook-1')]);
  const again = await Promise.all([workspaces.of('quillbrook-1'), workspaces.of('quillbrook-1')]);
  assert.deepEqual(
    [joined.map((settled) => settled.status), again.map(nameOf), opens()],
    [['rejected', 'rejected'], ['Quillbrook', 'Quillbrook'], 2],
  );
});

test('a workspace the copy did not have when named is read again next time, so one made since is found', async () => {
  const first = (await openKeptCopy()).copy;
  const store = new MemoryWorkspaces();
  const open = async (workspace: Workspace | null): Promise<CopyWorkspace> =>
    (await openCopy(new MemoryWorkspaces(workspace))).copy;
  const memberOf = (): Promise<null> => Promise.resolve(null);
  const workspaces = new CopyWorkspaces(first, { store, belonging: new FakeBelonging(new Map()), open, memberOf });
  const before = await workspaces.of('quillbrook-1');
  store.kept = makeQuillbrook();
  assert.deepEqual([before, nameOf(await workspaces.of('quillbrook-1'))], [null, 'Quillbrook']);
});

test("AC1: a person's place in a workspace is read from its own team: active members only, by its name", async () => {
  const { workspaces } = await makeCopy();
  const places = await Promise.all([
    workspaces.memberIn('quillbrook-1', makeEmail('omar')),
    workspaces.memberIn('quillbrook-1', makeEmail('zora')),
    workspaces.memberIn('gone-1', makeEmail('omar')),
    workspaces.allOf(makeEmail('omar')),
  ]);
  assert.deepEqual(places, [
    { id: 'quillbrook-1', name: 'Quillbrook', address: 'quillbrook', logo: null, role: 'manager' },
    null,
    null,
    ['quillbrook-1'],
  ]);
});

test('AC4: «Add» keeps an empty workspace beside the others, owned by its maker, who is its owner on opening it', async () => {
  const { workspaces, store } = await makeCopy();
  const made = await workspaces.make(makeNewcomer({ email: makeEmail('Omar') }), makeAsked({ name: '  Studio ' }));
  assert.deepEqual(
    [
      made,
      store.beside.map(({ settings }) => [settings.owner, settings.origin]),
      await workspaces.memberIn('made-1', makeEmail('omar')),
    ],
    [
      { id: 'made-1', name: 'Studio', address: 'studio' },
      [['omar@acme.example', 'made']],
      { id: 'made-1', name: 'Studio', address: 'studio', logo: null, role: 'owner' },
    ],
  );
});

test('AC4: «Add» with a name that is not one, or in a copy that holds no workspace yet, is refused and keeps nothing', async () => {
  const { workspaces, store } = await makeCopy();
  const empty = await makeCopy(0, (await openCopy()).copy);
  const refusals = await Promise.all([
    workspaces
      .make(makeNewcomer(), makeAsked({ name: '   ' }))
      .catch((error: unknown) => (error instanceof Error ? error.message : null)),
    workspaces
      .make(makeNewcomer(), makeAsked({ name: 'x'.repeat(201) }))
      .catch((error: unknown) => (error instanceof Error ? error.message : null)),
    empty.workspaces
      .make(makeNewcomer(), makeAsked())
      .catch((error: unknown) => (error instanceof Error ? error.message : null)),
  ]);
  assert.deepEqual(
    [refusals, store.beside.length + empty.store.beside.length],
    [
      [
        "A workspace's name is 1 to 200 characters",
        "A workspace's name is 1 to 200 characters",
        'This copy holds no workspace yet: sign in to make one',
      ],
      0,
    ],
  );
});

/** Quillbrook, the copy's first, deleted while Omar's demo is held beside it: the store, and the copy opened again over it. */
async function openWithoutFirst() {
  const store = new MemoryWorkspaces(makeQuillbrook());
  const { workspaces } = await openNamedCopy(store);
  await workspaces.welcome(makeNewcomer({ id: 'person-8', email: makeEmail('omar') }));
  await workspaces.first().remove({ by: 'copy key', name: 'Quillbrook' });
  return { store, reopened: (await openNamedCopy(store)).workspaces };
}

test('a copy whose first was deleted holds no first when opened again, and serves the others to their owners', async () => {
  const { reopened } = await openWithoutFirst();
  const served = await reopened.forPerson(makeEmail('omar'), null);
  assert.deepEqual(
    [reopened.first().held(), served.held()?.id, served.roleOf(makeEmail('omar'))],
    [null, 'made-1', 'owner'],
  );
});

test('a newcomer to a copy whose first was deleted gets a demo beside the others, and the copy still has no first', async () => {
  const { store, reopened } = await openWithoutFirst();
  await reopened.welcome(makeNewcomer({ id: 'person-9', email: makeEmail('zora') }));
  assert.deepEqual(
    [reopened.first().held(), store.kept, store.beside.map((one) => one.settings.owner)],
    [null, null, ['omar@acme.example', 'zora@acme.example']],
  );
});

test("once every workspace was deleted the next newcomer's demo is the copy's first", async () => {
  const { store, reopened } = await openWithoutFirst();
  await (await reopened.of('made-1'))?.remove({ by: { email: makeEmail('omar') }, name: 'Demo' });
  await reopened.welcome(makeNewcomer({ id: 'person-9', email: makeEmail('zora') }));
  assert.deepEqual([reopened.first().held()?.settings.owner, store.beside], ['zora@acme.example', []]);
});

test('«Add» in a copy whose first was deleted makes a workspace for a person of one beside it, and refuses a stranger', async () => {
  const { store, reopened } = await openWithoutFirst();
  const made = await reopened.make(makeNewcomer({ email: makeEmail('omar') }), makeAsked());
  await assert.rejects(reopened.make(makeNewcomer({ email: makeEmail('zora') }), makeAsked({ name: 'Zora' })), {
    message: 'This copy holds no workspace yet: sign in to make one',
  });
  assert.deepEqual([made.name, store.beside.map(({ name }) => name)], ['Studio', ['Demo', 'Studio']]);
});
