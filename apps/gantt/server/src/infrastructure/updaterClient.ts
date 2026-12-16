// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The copy's updater as the app reaches it: over the copy's internal network, with the secret the two share.
 *
 * @remarks
 * The updater's own routes (`interface/updater.ts`): `GET /progress` answers `{"progress": ...}`; `POST /update`
 * with `{"version": "<x.y.z>"}` answers 202 `{"progress": ...}`, or 422 `{"error": "<why>"}` when it refuses. Both
 * need `Authorization: Bearer <secret>`; without it they answer 401.
 */
import { z } from 'zod';
import type { Updater } from '../application/ports.ts';
import { RefusedError } from '../domain/recording.ts';
import type { UpdateProgress } from '../domain/updates.ts';
import { fetchSend, type HttpAnswer, type HttpRequest, type Send } from './http.ts';

/** Seconds the updater is waited for: it answers at once and runs the steps in the background. */
const TIMEOUT = 10;

/** An update's progress as the updater sends it. */
const PROGRESS = z.object({
  state: z.enum(['idle', 'running', 'done', 'rolledBack', 'failed']),
  target: z.string().nullable(),
  from: z.string().nullable(),
  step: z.enum(['download', 'backup', 'restart']).nullable(),
  lines: z.array(z.string()),
});

/** The updater's answer with a progress. */
const ANSWER = z.object({ progress: PROGRESS });

/** The updater's refusal. */
const REFUSAL = z.object({ error: z.string() });

/** Where the updater is and the secret it asks for. */
interface UpdaterAddress {
  /** `http://updater:8090`. */
  readonly url: string;
  readonly secret: string;
}

/** The updater over HTTP. */
export class HttpUpdater implements Updater {
  readonly #address: UpdaterAddress;
  readonly #send: Send;

  /** The updater at this address, asked with this sender (`fetch` by default). */
  constructor(address: UpdaterAddress, send: Send = fetchSend) {
    this.#address = address;
    this.#send = send;
  }

  /** Ask the updater to start; its refusal (422) becomes a RefusedError with its reason. */
  async start(version: string): Promise<UpdateProgress> {
    const answer = await this.#ask({ method: 'POST', path: '/update', body: JSON.stringify({ version }) });
    if (answer.status === 422) throw new RefusedError(REFUSAL.parse(JSON.parse(answer.text)).error);
    return this.#progressOf(answer);
  }

  /** Where the last update stands. */
  async progress(): Promise<UpdateProgress> {
    return this.#progressOf(await this.#ask({ method: 'GET', path: '/progress' }));
  }

  /** The progress in a 200 or 202 answer; any other status rejects, naming it. */
  #progressOf(answer: HttpAnswer): UpdateProgress {
    if (answer.status !== 200 && answer.status !== 202) {
      throw new Error(`the updater answered HTTP ${String(answer.status)}`);
    }
    return ANSWER.parse(JSON.parse(answer.text)).progress;
  }

  /** One request to the updater, with the secret. */
  #ask(call: {
    readonly method: HttpRequest['method'];
    readonly path: string;
    readonly body?: string;
  }): Promise<HttpAnswer> {
    const headers = {
      Accept: 'application/json',
      Authorization: `Bearer ${this.#address.secret}`,
      ...(call.body === undefined ? {} : { 'Content-Type': 'application/json' }),
    };
    const url = `${this.#address.url}${call.path}`;
    return this.#send({
      method: call.method,
      url,
      headers,
      timeout: TIMEOUT,
      ...(call.body === undefined ? {} : { body: call.body }),
    });
  }
}
