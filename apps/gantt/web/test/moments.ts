// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Every moment of the version and of who may reach the copy that GanttApp shows, and the zones the page knows. */
import type { GanttAppProps } from '../../design-system/index.d.ts';
import { makeEmail, makeSync } from './fixtures.ts';
import { makeWorkspaceView } from './settingUp.ts';
import { setupOf } from '../src/application/setupParts.ts';
import { emptyPlan } from '../src/domain/plan.ts';

/** The props of GanttApp that hold a moment beside the plan's own. */
type Moments = Required<Pick<GanttAppProps, 'version' | 'mcp' | 'googleSignIn' | 'agentKey'>>;

/** What an act never pressed here does. */
const unused = (): Promise<never> => Promise.reject(new Error('unused'));

/** The version built, the channel chosen, a client let in and used, the sign-in set, tried and failed, a key made: all at `at`. */
export function makeMoments(at: string): Moments {
  const by = 'Dana Reyes';
  const acts = { onSave: unused, onTest: unused, onCancel: unused, onRemove: unused };
  const client = { id: 'grant-1', client: 'claude', account: makeEmail('dana'), rights: 'read' } as const;
  return {
    version: { current: '1.4.0', build: 'abc1234', builtAt: at, channel: { value: 'edge', by, at } },
    mcp: { url: 'https://acme.vikha.example/mcp', clients: [{ ...client, at, last: at }] },
    googleSignIn: {
      ...{ state: 'failed', clientId: 'client-2', redirect: 'https://acme.vikha.example/auth/back', ...acts },
      ...{ set: { by, at }, tested: { name: by, email: makeEmail('dana'), at }, failed: { kind: 'cancelled', at } },
    },
    agentKey: {
      ...{ state: 'kept', set: { by, at }, address: 'https://acme.vikha.example/mcp' },
      ...{ onIssue: unused, onReplace: unused, onRemove: unused },
    },
  };
}

/** The zone the settings name, none where the person may not read them, and the one the plan names, null for none. */
export function makePlaced(zones: {
  settings?: string;
  plan?: string | null;
}): Pick<GanttAppProps, 'data' | 'workspaceSetup'> {
  const { settings, plan = null } = zones;
  return {
    data: { ...emptyPlan('2026-12-26'), sync: plan === null ? null : makeSync({ timezone: plan }) },
    workspaceSetup: settings === undefined ? null : setupOf(makeWorkspaceView({ timezone: settings }), null),
  };
}
