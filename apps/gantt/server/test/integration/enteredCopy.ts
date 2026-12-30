// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Acme's copy, wired over a real PostgreSQL with Quillbrook Studio planted beside it, and its person entered by name
 * (#245): their browser asks for either workspace by its `vikha_workspace` cookie, and they join or leave Quillbrook.
 */
import { workspaceMember } from '@vikha/domain';
import { nameEmail } from '../../src/domain/enteredNames.ts';
import { DbMembers } from '../../src/infrastructure/database/members.ts';
import { seatOf } from '../memoryMembers.ts';
import { posted } from '../authorizing.ts';
import { makeEmail } from '../factories.ts';
import { cookieHeader, cookiesSet } from '../signingIn.ts';
import { seedAcme, wiredCopy, type WiredCopy } from './acmeCopy.ts';
import { withMigrated } from './databases.ts';
import { plantQuillbrook, type Planted } from './quillbrook.ts';
import assert from 'node:assert/strict';

/** Acme's copy with Quillbrook beside it, and its person entered by name: their cookie and the address they are kept under. */
export interface Entered {
  readonly copy: WiredCopy;
  /** The two workspaces' ids. */
  readonly ids: { readonly acme: string; readonly quillbrook: string };
  /** Quillbrook as planted, with its agents' credentials. */
  readonly planted: Planted;
  readonly cookie: string;
  readonly email: string;
}

/** What a request answered: its status and its body. */
export interface Answer {
  readonly status: number;
  readonly body: string;
}

/** Plant Quillbrook beside the wired copy and enter Acme by name. */
async function entered(copy: WiredCopy): Promise<Entered> {
  const acme = copy.services.workspace.held()?.id ?? '';
  await seedAcme(copy.db, acme);
  const planted = await plantQuillbrook(copy.db);
  const answer = await copy.app.fetch(posted('/api/who', { name: 'Dana' }));
  const cookie = cookieHeader(cookiesSet(answer.headers.get('set-cookie') ?? ''));
  return { copy, ids: { acme, quillbrook: planted.id }, planted, cookie, email: nameEmail('Dana') };
}

/**
 * Send the request as the person entered, their browser asking for this workspace: its `vikha_workspace` cookie
 * replaced (none: the one entering set, if any).
 */
export async function asking(on: Entered, workspace: string | null, request: Request): Promise<Answer> {
  const headers = new Headers(request.headers);
  const others = on.cookie.split('; ').filter((pair) => !pair.startsWith('vikha_workspace='));
  headers.set('Cookie', workspace === null ? on.cookie : [...others, `vikha_workspace=${workspace}`].join('; '));
  const answer = await on.copy.app.fetch(new Request(request, { headers }));
  return { status: answer.status, body: await answer.text() };
}

/** One run over a throwaway database with Acme entered, the copy's own connections closed after it. */
export function withEntered<T>(body: (on: Entered) => Promise<T>): Promise<T> {
  return withMigrated(async (_db, url) => {
    const copy = await wiredCopy(url);
    try {
      return await body(await entered(copy));
    } finally {
      await copy.db.destroy();
    }
  });
}

/** The person kept in Quillbrook as a manager in this state, as Quillbrook's owner keeps them. */
export async function joinQuillbrook(on: Entered, state: 'active' | 'invited' | 'left'): Promise<void> {
  const member = workspaceMember({ email: on.email, person: null, role: 'manager', state });
  await new DbMembers(on.copy.db, assert.fail).change(
    on.ids.quillbrook,
    seatOf({
      member,
      by: makeEmail('zora'),
      note: 'Quillbrook hire',
    }),
  );
}
