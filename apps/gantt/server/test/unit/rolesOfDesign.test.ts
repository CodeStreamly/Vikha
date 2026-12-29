// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The shared domain's roles are the design system's: the table, the ready roles, and what every drawn member may do,
 * give and take in every drawn workspace, so that the page never shows a right the server refuses or hides one it gives.
 *
 * @remarks
 * What somebody not on the team is said to reach by «their own» is left out: the design system names it as nobody's id.
 */
import assert from 'node:assert/strict';
import { fc, test } from '@fast-check/vitest';
import * as domain from '@vikha/domain';
import type { RoleAsk, RoleSpace } from '@vikha/domain';
import { crossed, designed } from '../design.ts';
import { drafts, givers, givings, memberChanges, moves, roleMembers, someMembers, spaces } from '../drawnRoles.ts';

/** The design system's words for a drawn workspace, for each script to start with. */
const PLAN = `const R = NS.GanttRoles, C = NS.GanttClient, { space } = input;
  const data = { roles: space.roles, teams: space.teams, people: space.people.map((id) => ({ id })), members: input.members || [],
    projects: space.projects.map((p) => ({ id: p.id, team: p.people })) };
  const at = data.projects.map((p) => p.id).concat('*', 'lost');
  const asks = R.KINDS.flatMap((k) => k.acts.map((act) => ({ kind: k.id, act })));`;

/** What the design system's rules answer about the drawn workspace. */
function asked(script: string, input: { space: RoleSpace } & Record<string, unknown>): unknown {
  return designed(`${PLAN} ${script}`, input);
}

/** Every act of every kind. */
const ASKS: readonly Pick<RoleAsk, 'kind' | 'act'>[] = domain.ROLE_KINDS.flatMap(({ id, acts }) =>
  acts.map((act) => ({ kind: id, act })),
);

/** Every project a question is asked on: those of the list, the one to come and one that is not in the list. */
function projectsOf({ projects }: RoleSpace): string[] {
  return [...projects.map(({ id }) => id), '*', 'lost'];
}

/** What was found, whatever the order it is said in. */
function sorted(found: unknown): string[] {
  const all: unknown[] = Array.isArray(found) ? found : [];
  return all.map((one) => JSON.stringify(one)).sort();
}

test('the kinds, the ready roles with what they come with, and what is one’s own are the design system’s', () => {
  const script = `const R = NS.GanttRoles, words = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v.split(' ')]));
    return { kinds: R.KINDS.map(({ id, of, area, acts, whose }) => ({ id, of, area, acts, whose })), ready: R.READY, mine: words(R.MINE),
      roles: R.READY.map((id) => { const { ready, ...role } = R.ready(id); return { ...role, name: null }; }) };`;
  assert.deepEqual(
    designed(script, null),
    crossed({
      kinds: domain.ROLE_KINDS,
      ready: domain.ROLES_READY,
      mine: domain.MINE,
      roles: domain.ROLES_READY.map(domain.readyRole),
    }),
  );
});

test.prop([spaces, drafts, drafts])(
  'a role is read, saved and compared as the design system does',
  (space, was, draft) => {
    const script = `const saved = R.edit.save(data.roles, input.draft);
      return { list: R.list(data).map(({ ready, changed, ...role }) => ({ name: null, ...role })),
        saved: saved === data.roles ? null : saved.find((r) => r.id === input.draft.id),
        diff: R.diff(input.was, input.draft), rows: R.KINDS.map((k) => R.row(input.draft, k.id)) };`;
    const isLost = draft.from !== undefined && domain.roleMark(space.roles, draft) === null;
    assert.deepEqual(
      asked(script, { space, was, draft }),
      crossed({
        list: domain.rolesOf(space.roles),
        saved: isLost ? null : domain.roleSettled(space.roles, draft),
        diff: domain.roleDiff(was, draft),
        rows: domain.ROLE_KINDS.map((kind) => domain.roleRow(draft, kind)),
      }),
    );
  },
);

test.prop([spaces, roleMembers])(
  'a member is read as roles and exceptions, and may do and see what the design system says',
  (space, member) => {
    const script = `const k = R.kept(data, input.member), own = (l) => (l === 'all' ? l : l.filter((id) => id !== null));
      return { roles: k.roles || [], except: k.except || [], sees: at.map((p) => R.sees(data, input.member, p)),
        gives: asks.map(({ kind, act }) => [undefined, ...at].map((p) => R.gives(data, input.member, kind, act, p))),
        people: asks.map(({ kind, act }) => own(R.people(data, input.member, kind, act))) };`;
    const projects = projectsOf(space);
    assert.deepEqual(
      asked(script, { space, member }),
      crossed({
        ...domain.rolesKept(space.roles, member),
        sees: projects.map((project) => domain.seesProjectByRoles(space, member, project)),
        gives: ASKS.map((ask) =>
          [undefined, ...projects].map((project) => domain.gives(space, member, { ...ask, project })),
        ),
        people: ASKS.map((ask) => domain.peopleFor(space, member, ask)),
      }),
    );
  },
);

/** The projects a role is offered on: none said, every one, or some. */
const offeredOn = fc.constantFrom(undefined, 'all' as const, [], ['site'], ['app', 'lost']);

test.prop([givers, drafts, fc.option(drafts), offeredOn])(
  'a role is given and changed by whom the design system lets do it',
  ({ space, giver }, role, was, projects) => {
    const script = `const { giver, role, was, projects } = input;
      return { beyond: R.beyond(data, giver, role, projects), adds: R.adds(data, giver, was, role, projects),
        changes: R.changes(data, giver, role.id) };`;
    assert.deepEqual(
      asked(script, { space, giver, role, was, projects }),
      crossed({
        beyond: domain.beyond(space, giver, { role, projects }),
        adds: domain.adds(space, giver, { was, role, projects }),
        changes: domain.changesRole(space, giver, role.id),
      }),
    );
  },
);

test.prop([givers, memberChanges])(
  'a member’s access is changed by whom the design system lets do it',
  ({ space, giver }, change) => {
    const script = `return R.passes(data, input.giver, input.was, input.now);`;
    assert.deepEqual(sorted(domain.passes(space, giver, change)), sorted(asked(script, { space, giver, ...change })));
  },
);

test.prop([givers, roleMembers])(
  'a member’s roles are given by whom the design system lets do it',
  ({ space, giver }, member) => {
    const script = `return R.assigns(data, input.giver, input.member);`;
    assert.equal(domain.assigns(space, giver, member), asked(script, { space, giver, member }));
  },
);

test.prop([givers, someMembers, moves])(
  'a role is removed by whom the design system lets do it',
  ({ space, giver }, members, { from, to }) => {
    const script = `return R.removes(data, input.giver, input.from, input.to);`;
    assert.deepEqual(
      sorted(domain.removes(space, giver, { members, from, to })),
      sorted(asked(script, { space, giver, members, from, to })),
    );
  },
);

test.prop([spaces, roleMembers, givings, moves])(
  'a member’s record after a save is the design system’s',
  (space, member, held, move) => {
    const script = `const { member, held, move } = input;
      return { given: R.edit.give(data, member, held.roles, held.except), back: R.edit.back(data, member),
        moved: R.edit.move(data, [member], move.from, move.to)[0] };`;
    assert.deepEqual(
      asked(script, { space, member, held, move }),
      crossed({
        given: domain.memberGiven(space, member, held),
        back: domain.memberBack(space, member),
        moved: domain.memberMoved(space, member, move),
      }),
    );
  },
);
