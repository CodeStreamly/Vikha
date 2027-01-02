// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A workspace's agent key over HTTP (#417), for its owner: `GET /api/workspaces/<id>/agent-key` answers whether one is
 * kept, who set it, when, its mark, and where agents connect (`AgentKeyState` of `@vikha/domain`); `POST` issues the
 * first, `PUT` replaces the one kept and `DELETE` removes it, none with a body.
 *
 * @remarks
 * Each of the three acts says which key the page saw as `?seen=<mark>`, left out when it saw none.
 * The workspace is the one the path names, not the one open in the browser, so a page left open acts on the workspace
 * it shows after another is opened in another tab. `POST` and `PUT` answer the key too (`AgentKeyMade`), this once.
 * Refusals are `{"error", "kind"}`, and nothing is changed: 403 `notOwner` to a member who does not own it, 410 `gone`
 * where the copy has no such workspace or the person is not in it, 409 `changed` when the key is not the one the page
 * saw; 401 nobody signed in or entered; at a workspace's address any other id is refused as everything of another is
 * there, whether or not there is a workspace by it.
 *
 * @security the owner of the workspace named - asked of the store at each request (`application/agentKey.ts`), before
 * and apart from the rights guard, which judges the workspace open; a request with an agent's key names nobody
 */
import type { AgentKeyMade, AgentKeyRefusalKind, AgentKeyState } from '@vikha/domain';
import type { Context, Hono } from 'hono';
import { AgentKeyRefusedError } from '../application/agentKey.ts';
import type { KeptAgentKey } from '../application/agentKeyPorts.ts';
import type { SignedIn } from '../application/signInPorts.ts';
import { json, type Bound, type Ctx } from './answering.ts';
import { copyOrigin, isOfAnother, notMember } from './places.ts';
import type { Services, ServedWorkspaces } from './services.ts';

/** The one path of a workspace's key: its id as the copy makes them. */
const KEY = '/api/workspaces/:id{[A-Za-z0-9-]{1,64}}/agent-key';

/** The status each refusal takes. */
const STATUS: Readonly<Record<AgentKeyRefusalKind, number>> = { notOwner: 403, gone: 410, changed: 409 };

/** A request at the key's path. */
type KeyCtx = Context<Bound, typeof KEY>;

/** What an act is done with: the services of the workspace named, the person who asks, the key their page saw. */
interface Acting {
  readonly services: Services;
  readonly person: SignedIn;
  /** Its mark; null when the page saw none. */
  readonly seen: string | null;
}

/** What an act came to: the key kept after it, null for none, and its text when the act made it. */
interface Done {
  readonly kept: KeptAgentKey | null;
  readonly key?: string;
}

/** An act on the key, or its read. */
type Act = (acting: Acting) => Promise<Done>;

/** The key as its owner is told it. */
function standing(kept: KeptAgentKey | null): Omit<AgentKeyState, 'address'> {
  if (kept === null) return { state: 'none', set: null, mark: null };
  const { by, at, mark } = kept;
  return { state: 'kept', set: by === null ? null : { by, at }, mark };
}

/**
 * The act done, then the key as this act left it.
 *
 * @remarks
 * Nothing is read once the act is done: a key it kept is answered whatever comes after, and never as another's.
 */
async function acted(c: Ctx, acting: Acting, act: Act): Promise<Response> {
  const address = `${copyOrigin(c)}/mcp`;
  const { kept, key } = await act(acting);
  const state = { ...standing(kept), address };
  return json(c, 200, key === undefined ? state : ({ ...state, key } satisfies AgentKeyMade));
}

/** The workspace with this id; refused as gone when the copy has none. */
async function namedIn(served: ServedWorkspaces, id: string): Promise<Services> {
  const services = await served.of(id);
  if (services === null) throw new AgentKeyRefusedError('gone');
  return services;
}

/** The act's answer, or its refusal with the kind the page has words for. */
function answering(served: ServedWorkspaces, act: Act): (c: KeyCtx) => Promise<Response> {
  return async (c) => {
    const person = c.get('signedIn');
    if (person === undefined) return json(c, 401, { error: 'Enter first' });
    const id = c.req.param('id');
    if (isOfAnother(c, id)) return notMember(c);
    try {
      return await acted(c, { services: await namedIn(served, id), person, seen: c.req.query('seen') ?? null }, act);
    } catch (error: unknown) {
      if (!(error instanceof AgentKeyRefusedError)) throw error;
      return json(c, STATUS[error.kind], { error: error.message, kind: error.kind });
    }
  };
}

/** The key's read and its three acts. */
export function agentKeyRoutes(app: Hono<Bound>, served: ServedWorkspaces): void {
  const on = (act: Act): ReturnType<typeof answering> => answering(served, act);
  app.get(
    KEY,
    on(async ({ services, person }) => ({ kept: await services.agentKey.kept(person) })),
  );
  app.post(
    KEY,
    on(({ services, person, seen }) => services.agentKey.issue(person, seen)),
  );
  app.put(
    KEY,
    on(({ services, person, seen }) => services.agentKey.replace(person, seen)),
  );
  const remove = on(async ({ services, person, seen }) => {
    await services.agentKey.remove(person, seen);
    return { kept: null };
  });
  app.delete(KEY, remove);
}
