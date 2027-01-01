// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the exchange of a client's code ends and carries over of the grants it had.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { CodePlace, GrantPerson } from '../../src/domain/access.ts';
import { replacedBy, type Standing } from '../../src/domain/replacing.ts';
import { makeCodePlace } from '../access.ts';
import { makeEmail, makeGrantPerson, RESOURCE } from '../factories.ts';

/** A grant told by a name, of the connection `one` in Acme by Dana, unless changed. */
interface Named extends Standing {
  readonly name: string;
}

/** A live grant of this name. */
function makeStanding(name: string, over: Partial<Standing> = {}): Named {
  const grant = { workspace: 'workspace-1', connection: 'one', resource: RESOURCE, connectedAt: 1 };
  return { name, ...grant, person: makeGrantPerson(), ...over };
}

/** Omar. */
const omar: GrantPerson = makeGrantPerson({ email: makeEmail('omar'), name: 'Omar' });

/** The names of what a code for these places ends and carries over. */
function names(places: readonly CodePlace[], live: readonly Named[]): readonly (readonly string[])[] {
  const { ended, carried } = replacedBy({ resource: RESOURCE, places }, live);
  return [ended.map(({ name }) => name), carried.map(({ name }) => name)];
}

/** Acme, and Quillbrook left, both by Dana. */
const PLACES = [
  makeCodePlace({ person: makeGrantPerson() }),
  makeCodePlace({ workspace: 'quill-1', rights: null, person: makeGrantPerson() }),
];

test('what the code names ends, what it leaves too, and what its people gave beside it goes on', () => {
  const live = [
    makeStanding('acme'),
    makeStanding('quillbrook', { workspace: 'quill-1' }),
    makeStanding('lumen', { workspace: 'lumen-1' }),
    makeStanding('omar', { workspace: 'quill-1', person: omar }),
  ];
  assert.deepEqual(names(PLACES, live), [['acme', 'quillbrook', 'lumen'], ['lumen']]);
});

test('a connection the code names nothing of stays, and so does a grant for another MCP entry', () => {
  const live = [
    makeStanding('acme'),
    makeStanding('address', { workspace: 'lumen-1', resource: 'https://lumen.vikha.local/mcp' }),
    makeStanding('other', { workspace: 'lumen-1', connection: 'two' }),
    makeStanding('omar', { connection: 'two', person: omar }),
  ];
  assert.deepEqual(names(PLACES, live), [['acme'], []]);
});

test('of several in one workspace the last goes on, and none where the code lets the client in itself', () => {
  const live = [
    makeStanding('acme'),
    makeStanding('later', { workspace: 'lumen-1', connectedAt: 3 }),
    makeStanding('quillbrook', { workspace: 'quill-1', connection: 'two' }),
    makeStanding('sooner', { workspace: 'lumen-1', connection: 'two', connectedAt: 2 }),
    makeStanding('omar', { connection: 'two', person: omar }),
  ];
  assert.deepEqual(names(PLACES, live), [['acme', 'quillbrook', 'later', 'sooner'], ['later']]);
});

test('a grant of a person the code does not let the client in for stays with the tokens it has', () => {
  const live = [
    makeStanding('acme'),
    makeStanding('lumen', { workspace: 'lumen-1', person: omar }),
    makeStanding('nobody', { workspace: 'lumen-1', person: null }),
  ];
  assert.deepEqual(names(PLACES, live), [['acme'], []]);
});

test('one whose place the code only leaves has that place ended and nothing carried over', () => {
  const places = [
    makeCodePlace({ person: makeGrantPerson() }),
    makeCodePlace({ workspace: 'quill-1', rights: null, person: omar }),
  ];
  const live = [
    makeStanding('quillbrook', { workspace: 'quill-1', person: omar }),
    makeStanding('lumen', { workspace: 'lumen-1', person: omar }),
    makeStanding('dana', { workspace: 'lumen-1' }),
  ];
  assert.deepEqual(names(places, live), [['quillbrook', 'dana'], ['dana']]);
});

test('each of the two people a code lets the client in for keeps what they gave beside it', () => {
  const places = [makeCodePlace({ person: makeGrantPerson() }), makeCodePlace({ workspace: 'quill-1', person: omar })];
  const live = [
    makeStanding('acme'),
    makeStanding('lumen', { workspace: 'lumen-1' }),
    makeStanding('omar', { workspace: 'studio-1', person: omar }),
  ];
  assert.deepEqual(names(places, live), [
    ['acme', 'lumen', 'omar'],
    ['lumen', 'omar'],
  ]);
});

test('on a copy without sign-in what nobody is named for goes on, and what a person gave stays', () => {
  const live = [
    makeStanding('acme', { person: null }),
    makeStanding('lumen', { workspace: 'lumen-1', person: null }),
    makeStanding('omar', { workspace: 'quill-1', person: omar }),
  ];
  assert.deepEqual(names([makeCodePlace()], live), [['acme', 'lumen'], ['lumen']]);
});
