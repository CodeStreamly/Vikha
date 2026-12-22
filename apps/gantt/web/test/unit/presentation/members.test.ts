// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** «Team and access» as GanttApp's props: the members in its data with their save, nothing while the server gave none. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GanttAppProps, WorkspaceMember } from '../../../../design-system/index.d.ts';
import { emptyPlan } from '../../../src/domain/plan.ts';
import { refreshing, withMembers } from '../../../src/presentation/members.ts';

/** GanttApp's props with the empty plan of 3 Dec 2026, refreshing refused. */
function makeProps(): GanttAppProps {
  return { data: emptyPlan('2026-12-03'), onRefresh: () => Promise.reject(new Error('unused')) };
}

/** Dana, a finance member. */
function makeMember(): WorkspaceMember {
  return { person: 'dev-1', role: 'finance', state: 'active' };
}

void test('the members go into the data GanttApp draws, with the save that changes one', async () => {
  const saved: WorkspaceMember[] = [];
  const props = withMembers(makeProps(), {
    members: [makeMember()],
    onMemberSave: (member) => {
      saved.push(member);
      return Promise.resolve(member);
    },
  });
  await props.onMemberSave?.(makeMember(), { action: 'member.edit', comment: '', summary: '' });
  assert.deepEqual([props.data?.members, saved], [[makeMember()], [makeMember()]]);
});

void test('members the server could not give, or props with no plan yet, are left as they were', () => {
  const props = makeProps();
  const { data: _plan, ...bare } = makeProps();
  const onMemberSave = (): Promise<WorkspaceMember> => Promise.reject(new Error('unused'));
  assert.deepEqual(
    [
      withMembers(props, { members: null, onMemberSave }) === props,
      withMembers(bare, { members: [], onMemberSave }) === bare,
    ],
    [true, true],
  );
});

void test('a refreshed plan has the members the host has then, and stays as read while the server gave none', async () => {
  const onRefresh = () => Promise.resolve({ data: emptyPlan('2026-12-03'), mirrorAsOf: '2026-12-03T19:40' });
  const onMemberSave = (): Promise<WorkspaceMember> => Promise.reject(new Error('unused'));
  assert.deepEqual(
    [
      await refreshing({ onRefresh, team: () => ({ members: null, onMemberSave }) })(),
      await refreshing({ onRefresh, team: () => ({ members: [makeMember()], onMemberSave }) })(),
    ],
    [
      { data: emptyPlan('2026-12-03'), mirrorAsOf: '2026-12-03T19:40' },
      { data: { ...emptyPlan('2026-12-03'), members: [makeMember()] }, mirrorAsOf: '2026-12-03T19:40' },
    ],
  );
});
