// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The routes of versions and updates: what Settings shows, and the update its button starts.
 *
 * @remarks
 * `GET /api/updates` answers `{"updates": <status>}`, who chose the channel left out for one who may not; `POST /api/updates/check` asks the releases now and answers the same,
 * or 502 with the reason they could not be read; `POST /api/updates` with `{"version": "<x.y.z>"}` answers 202
 * `{"progress": ...}`, 400 for a body that is not one, 422 with the reason when the update is refused (no updater,
 * not a published release, not newer), and 502 when the registry or the updater could not be asked;
 * `PUT /api/updates/channel` with `{"channel": "stable" | "edge"}` keeps the copy's channel with who chose it and
 * answers `{"channel": ...}`, 400 for a body that is not one, 422 when the copy's `.env` decides it or it has no
 * updater (#374); `PUT /api/updates/night` with `{"on": true | false}` turns the copy's night updates on or off the same
 * way and answers `{"night": ...}`. The four that write answer 403 to one who may not (`rights.ts`): on a server, to
 * everybody but the copy's owner.
 */
import type { Hono } from 'hono';
import type { ErrorReporter } from '../application/ports.ts';
import { updatesTold } from '../application/updateStatus.ts';
import { RefusedError } from '../domain/recording.ts';
import type { UpdateProgress } from '../domain/updates.ts';
import { failed, json, withBody, type Bound, type Ctx } from './answering.ts';
import { firstLine, invalid, isMalformed, MAX_BODY, nightTurn, updateChannel, updateVersion } from './bodies.ts';
import { mayTouchCopy } from './rights.ts';
import type { Services } from './services.ts';
import { askingPerson } from './signIn.ts';

/** An update to start: the body naming the version, how to start it, and the 502's message before the reason. */
interface Starting {
  readonly text: string;
  readonly start: (version: string) => Promise<UpdateProgress>;
  readonly failure: string;
}

/** The update to the body's version started (202), or the answer that says why not (400, 422, 502). */
export async function startAnswer(
  c: Ctx,
  holder: { readonly reporter: ErrorReporter },
  starting: Starting,
): Promise<Response> {
  try {
    return json(c, 202, { progress: await starting.start(updateVersion(starting.text)) });
  } catch (error: unknown) {
    if (isMalformed(error)) return json(c, 400, { error: invalid('request for an update', error) });
    if (error instanceof RefusedError) return json(c, 422, { error: error.message });
    return failed(c, holder, { error, status: 502, message: `${starting.failure}: ${firstLine(error)}` });
  }
}

/** A person's choice about the copy's updates: what its body is, and the choice the body makes kept by whom it is made. */
interface Choosing {
  readonly what: string;
  readonly keep: (text: string, by: string) => Promise<Record<string, unknown>>;
}

/**
 * The choice the body makes kept, by the person the request comes from (200), or why not (400, 422).
 *
 * @security the copy's owner on a server, settings edit on its own machine (`rights.ts`) - who chose is the caller as
 * the server knows them, never a name the body gives.
 */
function choiceAnswer(c: Ctx, services: Services, { what, keep }: Choosing): Promise<Response> {
  const by = askingPerson(c, services)?.name ?? "the copy's owner";
  return withBody(c, MAX_BODY, async (text) => {
    try {
      return json(c, 200, await keep(text, by));
    } catch (error: unknown) {
      if (isMalformed(error)) return json(c, 400, { error: invalid(what, error) });
      if (error instanceof RefusedError) return json(c, 422, { error: error.message });
      throw error;
    }
  });
}

/** The routes of a person's choices for the whole copy: its channel, and whether it updates itself at night. */
function choiceRoutes(app: Hono<Bound>, services: Services): void {
  const { updates } = services;
  const channel: Choosing = {
    what: 'choice of the update channel',
    keep: async (text, by) => ({ channel: await updates.choose(updateChannel(text), by) }),
  };
  const night: Choosing = {
    what: 'turn of the night updates',
    keep: async (text, by) => ({ night: await updates.turnNight(nightTurn(text), by) }),
  };
  app.put('/api/updates/channel', (c) => choiceAnswer(c, services, channel));
  app.put('/api/updates/night', (c) => choiceAnswer(c, services, night));
}

/** The routes of versions and updates. */
export function updateRoutes(app: Hono<Bound>, services: Services): void {
  const start = (version: string): Promise<UpdateProgress> => services.updates.start(version);
  const failure = 'The update could not start';
  app.get('/api/updates', async (c) => {
    const status = await services.updates.status();
    return json(c, 200, { updates: updatesTold(status, await mayTouchCopy(c, services, { isAll: false })) });
  });
  app.post('/api/updates/check', async (c) => {
    try {
      return json(c, 200, { updates: await services.updates.check() });
    } catch (error: unknown) {
      return failed(c, services, { error, status: 502, message: `The check for updates failed: ${firstLine(error)}` });
    }
  });
  app.post('/api/updates', (c) => withBody(c, MAX_BODY, (text) => startAnswer(c, services, { text, start, failure })));
  choiceRoutes(app, services);
}
