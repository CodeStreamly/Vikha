// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What rights give, for every person, role and set of opened projects: a person not in the workspace does and sees
 * nothing, one who is in no more than their role with what was changed by hand, the owner everything any of them
 * does; and an AI client never more than the person who let it in allowed it.
 */
import assert from 'node:assert/strict';
import { fc, test } from '@fast-check/vitest';
import { PROJECT_TO_COME, ROLE_KINDS, type Role } from '@vikha/domain';
import { isRegisteredRedirect, type AgentRights } from '../../src/domain/access.ts';
import { OWNERS_RIGHTS, Rights } from '../../src/domain/rights.ts';
import { makeAccess, makeCodePlace } from '../access.ts';
import { PROJECTS } from '../drawnAccess.ts';
import { heldBy, ticked, type Tick, type Ticked } from '../drawnRights.ts';
import { makeAuthorizationAsk, makeGrantPerson, makeRegistration, makeTokenAsk, RESOURCE } from '../factories.ts';
import { rightsBy } from '../rights.ts';

/** A plan of the drawn projects with nobody on it. */
const GROUND = { projects: PROJECTS.map((id) => ({ id, team: [] })), people: [] };

/** Whether they are in the workspace. */
const states = fc.constantFrom('active' as const, 'active' as const, 'invited' as const, 'left' as const);

/** Every act of a kind that is a project's. */
const PROJECT_TICKS = ROLE_KINDS.filter(({ of }) => of === 'project').flatMap(({ id, acts }) =>
  acts.map((act): Tick => [id, act]),
);

/**
 * The projects where the person's one role lets them do it with anybody's records, of these and one that is still to
 * come; a reach narrower than a project opens nobody's to one who is nobody of the plan.
 */
function openTo({ can, projects }: Ticked, [kind, act]: Tick): string[] {
  const row = can[kind];
  const offered = ROLE_KINDS.find(({ id }) => id === kind);
  if (row?.do.includes(act) !== true || offered === undefined) return [];
  if (row.whose === 'own' || row.whose === 'people') return [];
  const isEverywhere = row.whose === 'all' && offered.whose.includes('all');
  return [...PROJECTS, PROJECT_TO_COME].filter(
    (project) => isEverywhere || projects === 'all' || projects.some((id) => id === project),
  );
}

test.prop([ticked, states, fc.constantFrom(...PROJECT_TICKS)])(
  'a person does what their role ticks on the projects it is given on, everywhere when it reaches all, and only while in',
  (one, state, [kind, act]) => {
    const [space, member] = heldBy(GROUND, { ...one, person: null });
    const rights = new Rights(space, { ...member, state });
    assert.deepEqual(
      [...PROJECTS, PROJECT_TO_COME].filter((project) => rights.mayOthers(kind, act, project)),
      state === 'active' ? openTo(one, [kind, act]) : [],
    );
  },
);

test.prop([ticked, states, fc.constantFrom(...PROJECT_TICKS)])(
  'an act on a project is open where it is with anybody’s records, and by a reach to one’s own alone only on the projects given',
  (one, state, [kind, act]) => {
    const [space, member] = heldBy(GROUND, one);
    const rights = new Rights(space, { ...member, state });
    const beyond = [...PROJECTS, PROJECT_TO_COME].filter(
      (project) => rights.may(kind, act, project) && !rights.mayOthers(kind, act, project),
    );
    const given = one.projects === 'all' ? [...PROJECTS, PROJECT_TO_COME] : one.projects;
    assert.deepEqual(
      [beyond.filter((project) => !given.includes(project)), state === 'active' || beyond.length === 0],
      [[], true],
    );
  },
);

test.prop([ticked, states])('a person sees every project their role is given on, and none unless in', (one, state) => {
  const [space, member] = heldBy(GROUND, one);
  const { seen, sees } = { seen: new Rights(space, { ...member, state }), sees: one.projects };
  const given = PROJECTS.filter((id) => sees === 'all' || sees.includes(id));
  assert.deepEqual(
    [given.filter((id) => !seen.sees(id)), PROJECTS.filter((id) => state !== 'active' && seen.sees(id))],
    [state === 'active' ? [] : given, []],
  );
});

test.prop([fc.constantFrom(...ROLE_KINDS), fc.constantFrom(...PROJECTS, null)])(
  'the owner does everything there is to do, to every project and everybody',
  ({ acts, id }, project) => {
    assert.deepEqual(
      acts.filter((act) => !OWNERS_RIGHTS.may(id, act, project) || !OWNERS_RIGHTS.mayFor(id, act, 'dev-1')),
      [],
    );
  },
);

test('a word that is no kind and no act of one opens nothing, whatever a role says of it', () => {
  const role: Role = { id: 'R-1', name: 'Drawn', can: { plan: { do: ['see', 'delete'], whose: 'all' } } };
  const rights = rightsBy(role, GROUND);
  assert.deepEqual(
    [rights.may('plan', 'see'), rights.may('plan', 'delete'), rights.may('costs', 'see')],
    [true, false, false],
  );
});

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
