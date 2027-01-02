// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Setting up the copy's own Google sign-in from Settings (#237): `GET /api/copy/sign-in` answers how it stands
 * (`CopySignIn` of `@vikha/domain`), and each change answers the same after it.
 *
 * @remarks
 * `PUT /api/copy/sign-in` with `{"clientId", "secret", "audience": "company" | "anyone"}` puts the client on trial,
 * where it signs nobody in, and asks Google whether it knows it; a null secret keeps the one kept for this very client,
 * 400 with `reason: "no-secret"` when there is none, and 400 for a body that is not one. `DELETE /api/copy/sign-in/trial` forgets the client on trial;
 * `DELETE /api/copy/sign-in` the one in use too, whose sessions end. Each change is a line in the history of the
 * workspace the request is served from, on a server of the copy's first.
 *
 * Where the copy's environment names a sign-in server the copy keeps no client, and every route answers 404.
 *
 * @security the copy's owner - on its own machine the owner of the workspace the request is served from, on a server
 * the owner of its first workspace; anybody else 403, the read too, and so is a request that names nobody: an agent's
 * key reaches none of it. The client's secret is in no answer.
 */
import { NO_SECRET_KEPT, type CopySignIn, type CopySignInSave } from '@vikha/domain';
import type { Hono } from 'hono';
import { z } from 'zod';
import { afterKept } from '../application/afterSave.ts';
import type { SignInSetup } from '../application/signInSetup.ts';
import type { SignedIn } from '../application/signInPorts.ts';
import type { WorkspaceEntry } from '../application/workspacePorts.ts';
import { copyOwnersOnly } from '../domain/copyOwner.ts';
import type { Workspace } from '../domain/workspace.ts';
import { json, type Bound, type Ctx } from './answering.ts';
import { MAX_BODY, read } from './bodies.ts';
import { isOwnerOfCopy } from './copyOwner.ts';
import { isLocalCopy } from './hosts.ts';
import { bodyAnswered } from './refusals.ts';
import { servicesIn } from './requestWorkspace.ts';
import type { Services } from './services.ts';

/** An id or a secret as it is copied from the provider's page, the spaces around it dropped. */
const COPIED = z.string().trim().min(1).max(300);

/** The client as Settings sends it. */
const SAVE: z.ZodType<CopySignInSave> = z
  .object({ clientId: COPIED, secret: COPIED.nullable(), audience: z.enum(['company', 'anyone']) })
  .strict();

/** The answer to a save that brings no secret where none is kept for its client. */
const NO_SECRET = 'Type the secret of this client: none is kept for it';

/** Told to anybody who is not the copy's owner. */
export const OWNERS_ONLY = copyOwnersOnly('sets up its Google sign-in');

/** One who may set the sign-in up, and what it is set up with. */
export interface Setting {
  readonly setup: SignInSetup;
  readonly person: SignedIn;
}

/** The person the request comes from, when they are the copy's owner; null otherwise. */
export async function ownerAsking(c: Ctx, first: Services): Promise<SignedIn | null> {
  const person = c.get('signedIn') ?? null;
  const isAllowedHere = c.get('rights')?.isOwner === true;
  return (await isOwnerOfCopy(c, first, { email: person?.email ?? null, isAllowedHere })) ? person : null;
}

/** What `use` answers for the copy's owner; 404 where the copy keeps no client of its own, 403 to anybody else. */
async function forOwner(c: Ctx, first: Services, use: (setting: Setting) => Promise<Response>): Promise<Response> {
  const setup = first.signInSetup;
  if (setup === null) return json(c, 404, { error: 'Not Found' });
  const person = await ownerAsking(c, first);
  if (person === null) return json(c, 403, { error: OWNERS_ONLY });
  return use({ setup, person });
}

/**
 * How the copy's sign-in stands, as the one who asks reads it: on its own machine they are told of themselves alone, by
 * their name and by each address the workspace served knows its owner by, past another's pass by their own; on a server, whose copy is one company's, of
 * everybody.
 */
function viewOf(c: Ctx, { setup, person }: Setting): Promise<CopySignIn> {
  const isOnOwnMachine = isLocalCopy(c);
  const { workspace } = servicesIn(c);
  const isThem = (who: string): boolean => who === person.name || workspace.roleOf(who) === 'owner';
  return setup.view({
    isOnOwnMachine,
    isByName: c.get('signedInBy')?.way.kind === 'name',
    knows: (who) => !isOnOwnMachine || isThem(who),
    passed: workspace.held()?.settings.signInPass,
  });
}

/** A change of the copy's sign-in as a line in a workspace's history: by whom, and what they did. */
export function setupLine({ email }: SignedIn, what: string): WorkspaceEntry {
  return { by: email.toLowerCase(), comment: '', summary: `Google sign-in: ${what}` };
}

/** The workspace as held: what a line in its history alone changes of it. */
export function unchanged(held: Workspace): Workspace {
  return held;
}

/** The change written into the history of the workspace it is of: the one served, on a server the copy's first. */
async function written(c: Ctx, first: Services, { by, what }: { by: SignedIn; what: string }): Promise<void> {
  const { workspace } = isLocalCopy(c) ? servicesIn(c) : first;
  await workspace.edit(unchanged, setupLine(by, what));
}

/** How the sign-in stands, with 200. */
async function viewed(c: Ctx, setting: Setting): Promise<Response> {
  return json(c, 200, await viewOf(c, setting));
}

/** A change that was kept: written into the history, and answered with how the sign-in stands after it. */
function told(c: Ctx, first: Services, { setting, what }: { setting: Setting; what: string }): Promise<Response> {
  return afterKept(async () => {
    await written(c, first, { by: setting.person, what });
    return viewed(c, setting);
  });
}

/**
 * `PUT /api/copy/sign-in`: the client put on trial, answered with how the sign-in stands after it.
 *
 * @security whose the copy is - asked again once the whole body has come
 */
function saved(c: Ctx, first: Services): Promise<Response> {
  const put = (text: string): Promise<Response> =>
    forOwner(c, first, async (setting) => {
      const { setup, person } = setting;
      if (!(await setup.save(read(SAVE, text), person.name)))
        return json(c, 400, { error: NO_SECRET, reason: NO_SECRET_KEPT });
      return told(c, first, { setting, what: 'client saved' });
    });
  return bodyAnswered(c, { limit: MAX_BODY, forbidding: null }, put);
}

/** What a delete forgets: how, answering whether there was anything to forget, and its line in the history. */
interface Forgetting {
  readonly forget: (setup: SignInSetup) => Promise<boolean>;
  readonly what: string;
}

/** The client on trial forgotten. */
const DROP: Forgetting = { forget: (setup) => setup.drop(), what: 'trial dropped' };

/** The client in use forgotten, with the one on trial. */
const REMOVE: Forgetting = { forget: (setup) => setup.remove(), what: 'removed' };

/** A delete's answer: how the sign-in stands after it; nothing is written where there was nothing to forget. */
function forgetting(first: Services, { forget, what }: Forgetting): (c: Ctx) => Promise<Response> {
  return (c) =>
    forOwner(c, first, async (setting) => {
      return (await forget(setting.setup)) ? told(c, first, { setting, what }) : viewed(c, setting);
    });
}

/** The routes that set up the copy's own sign-in, `first` the services of the copy's first workspace. */
export function signInSetupRoutes(app: Hono<Bound>, first: Services): void {
  app.get('/api/copy/sign-in', (c) => forOwner(c, first, (setting) => viewed(c, setting)));
  app.put('/api/copy/sign-in', (c) => forOwner(c, first, () => saved(c, first)));
  app.delete('/api/copy/sign-in/trial', forgetting(first, DROP));
  app.delete('/api/copy/sign-in', forgetting(first, REMOVE));
}
