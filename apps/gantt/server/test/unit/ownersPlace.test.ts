// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The owner of a workspace a person made is on its team: put there when they come in, once, by the address that owns
 * it; nobody else is, nor an owner who has a place, nor one of a workspace whose people come from elsewhere.
 *
 * @remarks
 * Pat (`makeNewcomer`) owns the workspace, made with nobody on its team, unless a test says otherwise.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { placeOwner } from '../../src/application/placingOwner.ts';
import { nameEmail } from '../../src/domain/enteredNames.ts';
import { isOwnerOff, ownerPlaced } from '../../src/domain/ownersPlace.ts';
import type { Workspace, WorkspaceSettings } from '../../src/domain/workspace.ts';
import { makeKeptWorkspace, makeNewcomer, makeSeedTeam, openCopy, openKeptCopy } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { makeWorkspaceSettings } from '../workspaces.ts';

/** Pat's workspace, its settings otherwise as given. */
function makePats(over: Partial<WorkspaceSettings> = {}): Workspace {
  const settings = makeWorkspaceSettings({ origin: 'made', owner: makeNewcomer().email, ...over });
  return makeKeptWorkspace({ settings });
}

/** Pat's card on the team. */
const CARD = { name: 'Pat Lee', account: 'person-7', email: makeEmail('pat') };

/** Whether Pat, coming in, is to be put on the team of a workspace with these settings. */
const CASES: readonly (readonly [string, Partial<WorkspaceSettings>, boolean])[] = [
  ['made with nobody on its team', {}, true],
  ['whose team holds a time zone alone', { team: { timezone: 'Europe/Lisbon' } }, true],
  ['whose team names others alone', { team: { person: [{ name: 'Dana', account: 'dev-1' }] } }, true],
  ['whose tracker they said they are nobody in', { matches: { [makeEmail('pat')]: null } }, true],
  ['whose team has them', { team: { person: [CARD] } }, false],
  ['in whose tracker they are somebody', { matches: { [makeEmail('pat')]: 'pm-1' } }, false],
  ['of another owner', { owner: makeEmail('omar') }, false],
  ['drafted from the environment', { origin: 'environment' }, false],
  ['that is the example', { origin: 'demo' }, false],
];

for (const [workspace, over, isOff] of CASES) {
  test(`the owner is ${isOff ? 'to be put' : 'not put'} on the team of a workspace ${workspace}`, () => {
    assert.equal(isOwnerOff(makePats(over), makeNewcomer()), isOff);
  });
}

test('the owner’s card is added after the others, the time zone and all else of the workspace as they were', () => {
  const held = makePats({ team: makeSeedTeam() });
  const placed = ownerPlaced(makeNewcomer({ email: 'Pat@Acme.example' }))(held, {});
  const team = { ...makeSeedTeam(), person: [...(makeSeedTeam().person ?? []), CARD] };
  assert.deepEqual(placed, { ...held, settings: { ...held.settings, team } });
});

test('the owner’s card holds the address that owns the workspace, whichever of theirs they came in by', () => {
  const held = makePats({ owner: nameEmail('Pat'), ownerAccount: makeNewcomer().email });
  const placed = ownerPlaced(makeNewcomer())(held, {});
  assert.deepEqual(
    [isOwnerOff(held, makeNewcomer()), placed?.settings.team?.person, ownerPlaced(makeNewcomer())(placed ?? held, {})],
    [true, [{ name: 'Pat Lee', account: 'pat-77ca70195676c8da', email: nameEmail('Pat') }], null],
  );
});

test('the owner coming in is on the team and on the plan at once, with a line of history, and is put there once', async () => {
  const { copy, store } = await openKeptCopy({ settings: makePats().settings });
  await Promise.all([placeOwner(copy, makeNewcomer()), placeOwner(copy, makeNewcomer())]);
  const { plan } = await copy.parts().plans.last();
  assert.deepEqual(
    [store.kept?.settings.team, plan.people.map(({ id, name }) => [id, name]), store.log],
    [
      { person: [CARD] },
      [['person-7', 'Pat Lee']],
      [{ by: 'pat@acme.example', comment: '', summary: 'The owner, Pat Lee, is on the team' }],
    ],
  );
});

test('one who is to have no place, or has it already, costs the workspace no save', async () => {
  const placed = makePats({ team: { person: [CARD] } });
  const copy = { held: () => placed, edit: () => Promise.reject(new Error('unused')) };
  await placeOwner(copy, makeNewcomer());
  await placeOwner(copy, makeNewcomer({ email: makeEmail('omar') }));
  assert.equal(isOwnerOff(placed, makeNewcomer()), false);
});

test('nobody is put on the team of a copy that holds no workspace, nor somebody who is not the owner', async () => {
  const kept = await openKeptCopy({ settings: makePats().settings });
  await placeOwner(kept.copy, makeNewcomer({ email: makeEmail('omar') }));
  const empty = await openCopy();
  await placeOwner(empty.copy, makeNewcomer());
  assert.deepEqual([kept.store.kept?.settings.team, kept.store.log, empty.store.log], [undefined, [], []]);
});
