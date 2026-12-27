// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What rights give, for every person, role and set of opened projects: a person not in the workspace does and sees
 * nothing, one who is in no more than their role with what was changed by hand, the owner everything any of them
 * does; and an AI client never more than the person who let it in allowed it.
 */
import assert from 'node:assert/strict';
import { fc, test } from '@fast-check/vitest';
import {
  ACCESS_AREAS,
  accessOf,
  canDo,
  seesProject,
  workspaceMember,
  type AccessArea,
  type AccessLevel,
  type WorkspaceMember,
} from '@vikha/domain';
import { isRegisteredRedirect, type AgentRights } from '../../src/domain/access.ts';
import { makeAccess, makeCodePlace } from '../access.ts';
import { beyond, drawnMember, LEVELS, PROJECTS } from '../drawnAccess.ts';
import { makeAuthorizationAsk, makeGrantPerson, makeRegistration, makeTokenAsk, RESOURCE } from '../factories.ts';

/** What each role gives before anything is changed by hand, in the order of the areas; a client no project. */
const GIVEN: Readonly<Record<string, readonly AccessLevel[]>> = {
  manager: ['edit', 'edit', 'edit', 'edit', 'edit', 'edit', 'edit', 'view', 'view'],
  member: ['edit', 'edit', 'view', 'view', 'view', 'none', 'view', 'none', 'none'],
  finance: ['view', 'none', 'view', 'view', 'view', 'edit', 'view', 'none', 'none'],
  client: ['view', 'none', 'view', 'none', 'none', 'none', 'none', 'none', 'none'],
};

/** The level the person was given in the area: by hand, else by their role; none to one who is not in. */
function givenIn({ role, access, state }: WorkspaceMember, area: AccessArea): AccessLevel {
  if (state !== 'active') return 'none';
  return access.areas?.[area] ?? GIVEN[role]?.[ACCESS_AREAS.indexOf(area)] ?? 'none';
}

/** The projects opened to the person: by hand, else every one; none to a client, nor to one who is not in. */
function openedTo({ role, access, state }: WorkspaceMember): readonly string[] {
  if (state !== 'active' || role === 'client') return [];
  const projects = access.projects ?? 'all';
  return projects === 'all' ? PROJECTS : projects;
}

/** Any person of the workspace. */
const members = drawnMember('dana');

test.prop([members, fc.constantFrom(...ACCESS_AREAS)])(
  'a person views and edits an area only as far as they were given it, by hand or by their role, and only while in',
  (member, area) => {
    const reach = LEVELS.indexOf(givenIn(member, area));
    assert.deepEqual([canDo(member, area, 'view'), canDo(member, area, 'edit')], [reach >= 1, reach >= 2]);
  },
);

test.prop([members])(
  'a person sees the projects opened to them and no other, a client none, and only while in',
  (member) => {
    assert.deepEqual(
      PROJECTS.filter((project) => seesProject(member, project)),
      openedTo(member),
    );
  },
);

test.prop([members, drawnMember('nadia')])(
  'the owner’s rights hold every person’s, whatever was changed by hand on either',
  (member, other) => {
    const owner = workspaceMember({ ...other, role: 'owner' });
    assert.deepEqual(beyond(accessOf(member), accessOf(owner)), []);
  },
);

/** What a person may allow a client. */
const agentRights = fc.constantFrom<AgentRights>('read', 'propose');

test.prop([agentRights, fc.array(agentRights, { maxLength: 3 }), fc.nat({ max: 3 })])(
  'a client holds the rights its person gave last, as that person, however often it takes new tokens',
  async (allowed, changes, renewals) => {
    const { access, tokens, connections } = makeAccess();
    await access.register(makeRegistration());
    await access.allow(await access.check(makeAuthorizationAsk(), RESOURCE), [
      makeCodePlace({ rights: allowed, person: makeGrantPerson() }),
    ]);
    let held = await tokens.exchange(makeTokenAsk());
    for (const rights of changes) await connections.change('client-2', rights);
    for (let turn = 0; turn < renewals; turn += 1) {
      held = await tokens.refresh({ clientId: 'client-1', refreshToken: held.refresh });
    }
    const verified = await tokens.verify(held.access, RESOURCE);
    assert.deepEqual([verified?.rights, verified?.grants[0]?.person], [changes.at(-1) ?? allowed, makeGrantPerson()]);
  },
);

/** An address a client may be sent back to, by its parts. */
const redirects = fc.record({
  origin: fc.constantFrom('http://localhost', 'http://127.0.0.1', 'https://localhost', 'https://agent.acme.example'),
  port: fc.constantFrom('', ':4100', ':51000'),
  path: fc.constantFrom('/callback', '/other'),
});

test.prop([redirects, redirects])(
  'a client is sent back only to the address it registered, on another port only on its own machine over plain HTTP',
  (kept, asked) => {
    const isSamePlace = kept.origin === asked.origin && kept.path === asked.path;
    const isAnyPort = asked.origin.startsWith('http://');
    const [registered, given] = [kept, asked].map(({ origin, port, path }) => `${origin}${port}${path}`);
    assert.equal(
      isRegisteredRedirect([registered ?? ''], given ?? ''),
      isSamePlace && (isAnyPort || kept.port === asked.port),
    );
  },
);
