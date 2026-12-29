// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What a workspace holds that a page shows, as the mark of it is worked out over. */
import type { Shown } from '../src/domain/seenMark.ts';
import { makeEmptyPlan } from './planning.ts';

/** What the workspace holds: an empty plan and nothing else, unless given. */
export function makeShown(over: Partial<Shown> = {}): Shown {
  return {
    name: 'Acme',
    logo: null,
    built: { plan: makeEmptyPlan(), notes: [] },
    today: '2026-12-03',
    settings: null,
    workspace: null,
    problems: { to: 'github' },
    members: [],
    roles: [],
    connections: [],
    agentKey: null,
    ...over,
  };
}
