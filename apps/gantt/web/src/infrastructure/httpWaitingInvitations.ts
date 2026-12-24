// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The invitations that wait for the browser's accounts (`GET /api/invitations`, `POST /api/invitations/accept-open`,
 * `apps/gantt/server/src/interface/openInvitations.ts`) as the page's WaitingInvitationSource.
 *
 * @remarks
 * The list answers 200 `{"invitations": [...]}`, refused whole when it holds one the page cannot read. An accept
 * answers 200 as a switch does (`httpWorkspaces.ts`). Any other answer (400, 401, 403, 404, 410) rejects with the
 * server's `error`.
 */
import type { WaitingInvitation, WaitingInvitationSource } from '../application/waitingInvitations.ts';
import { openedAt } from './httpWorkspaces.ts';
import { fieldOf, isTextOrNull, jsonRequest, listedIn, namedOf, readRequest, textOf } from './serverAnswer.ts';
import type { Fetch } from './serverAnswer.ts';

/** The invitation, when it names its workspace, who invited and the address, with the icon as text or null. */
function invitationOf(value: unknown): WaitingInvitation | null {
  const [workspace, logo] = [namedOf(fieldOf(value, 'workspace')), fieldOf(value, 'logo')];
  const [by, email] = [textOf(value, 'by'), textOf(value, 'email')];
  const isWhole = workspace !== null && by !== null && email !== null && isTextOrNull(logo);
  return isWhole ? { workspace, logo, by, email } : null;
}

/** GET /api/invitations lists, POST /api/invitations/accept-open accepts. */
export function httpWaitingInvitations(fetchFn: Fetch<'GET' | 'POST'>): WaitingInvitationSource {
  return {
    list: async () => listedIn(await fetchFn('/api/invitations', readRequest('GET')), 'invitations', invitationOf),
    accept: async ({ workspace, email }) => {
      const asked = jsonRequest('POST', { workspace: workspace.id, email });
      return openedAt(await fetchFn('/api/invitations/accept-open', asked));
    },
  };
}
