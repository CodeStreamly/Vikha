// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The product's published releases: the tags of its image in the public container registry, read anonymously.
 *
 * @remarks
 * The OCI distribution API (https://github.com/distribution/distribution/blob/main/docs/content/spec/api.md):
 * `GET /v2/<name>/tags/list?n=<count>` answers `{"name": ..., "tags": [...]}` in lexical order, and a `Link` header
 * `</v2/<name>/tags/list?last=<tag>&n=<count>>; rel="next"` while more remain. Without a token the registry answers
 * 401 with `WWW-Authenticate: Bearer realm="https://ghcr.io/token",service="ghcr.io",scope="repository:<name>:pull"`;
 * a token for a public image is given to anyone by `GET <realm>?scope=...&service=...`, answered `{"token": ...}`
 * (the token spec, docs/content/spec/auth/token.md). A private image's token is refused (401 `UNAUTHORIZED`).
 */
import { z } from 'zod';
import type { ReleaseFeed } from '../application/ports.ts';
import { fetchSend, type HttpAnswer, type Send } from './http.ts';

/** Seconds the registry is waited for, each call; Settings waits on it. */
const TIMEOUT = 10;

/** Tags asked for per page. */
const PAGE = 1000;

/** The most pages read: far more tags than releases will ever be. */
const MAX_PAGES = 10;

/** The token's answer. */
const TOKEN = z.object({ token: z.string().min(1) });

/** A page of tags. */
const TAGS = z.object({ tags: z.array(z.string()).nullable() });

/** The image whose tags are the releases: the registry's address and the repository's name. */
interface Image {
  /** `https://ghcr.io`. */
  readonly registry: string;
  /** `codestreamly/vikha`. */
  readonly repository: string;
}

/** The product's image on GitHub's registry. */
const PRODUCT_IMAGE: Image = { registry: 'https://ghcr.io', repository: 'codestreamly/vikha' };

/** The next page's path from a `Link` header, or null when there is none. */
export function nextPage(link: string | null): string | null {
  const match = /<([^>]+)>\s*;\s*rel="?next"?/u.exec(link ?? '');
  return match?.[1] ?? null;
}

/** The registry's answer as a readable failure, for a status that is not 200. */
function refusal(answer: HttpAnswer, image: string): Error {
  if (answer.status === 401 || answer.status === 403) {
    return new Error(`the registry does not let anyone read ${image}: the image is not public`);
  }
  if (answer.status === 404) return new Error(`the registry has no image ${image}`);
  return new Error(`the registry answered HTTP ${String(answer.status)} for ${image}`);
}

/** The image's tags in its registry, read with an anonymous pull token. */
export class RegistryReleases implements ReleaseFeed {
  readonly #image: Image;
  readonly #send: Send;

  /** The tags of this image, asked with this sender (`fetch` by default). */
  constructor(image: Image = PRODUCT_IMAGE, send: Send = fetchSend) {
    this.#image = image;
    this.#send = send;
  }

  /** Every tag published, page by page; rejects with a readable reason when the registry cannot be read. */
  async versions(): Promise<readonly string[]> {
    const token = await this.#token();
    const tags: string[] = [];
    let path: string | null = `/v2/${this.#image.repository}/tags/list?n=${String(PAGE)}`;
    for (let page = 0; path !== null && page < MAX_PAGES; page += 1) {
      const answer = await this.#get(new URL(path, this.#image.registry).toString(), token);
      tags.push(...(TAGS.parse(JSON.parse(answer.text)).tags ?? []));
      path = nextPage(answer.header('Link'));
    }
    return tags;
  }

  /** An anonymous token to pull (and so list) the image. */
  async #token(): Promise<string> {
    const host = new URL(this.#image.registry).host;
    const params = new URLSearchParams({ scope: `repository:${this.#image.repository}:pull`, service: host });
    const answer = await this.#get(`${this.#image.registry}/token?${params.toString()}`, null);
    return TOKEN.parse(JSON.parse(answer.text)).token;
  }

  /** A GET with the token; rejects with a readable reason when it fails or answers anything but 200. */
  async #get(url: string, token: string | null): Promise<HttpAnswer> {
    const name = `${new URL(this.#image.registry).host}/${this.#image.repository}`;
    const headers = { Accept: 'application/json', ...(token === null ? {} : { Authorization: `Bearer ${token}` }) };
    const answer = await this.#send({ method: 'GET', url, headers, timeout: TIMEOUT }).catch((error: unknown) => {
      const reason = error instanceof Error ? error.name : 'Error';
      throw new Error(`the registry of ${name} could not be reached (${reason})`, { cause: error });
    });
    if (answer.status !== 200) throw refusal(answer, name);
    return answer;
  }
}

/** Where a release's notes are on GitHub; the version is appended. */
export const RELEASE_NOTES = 'https://github.com/codestreamly/vikha/releases/tag/vikha-v';

/** The guide to installing and updating a copy by command. */
export const UPDATE_GUIDE = 'https://github.com/codestreamly/vikha/blob/main/deploy/README.md';

/** How long a list is kept: five minutes when read, so a new release reaches Settings soon; a minute after a failure. */
export const KEPT = { read: 300_000, failed: 60_000 } as const;

/** What was last asked: the list or its failure, and until when it is kept. */
interface Kept {
  readonly answer: Promise<readonly string[]>;
  readonly until: number;
}

/**
 * The releases, asked of the registry at most once in five minutes (once a minute after a failure).
 *
 * @remarks
 * Kept on purpose: Settings asks for the status every few seconds while an update runs; the registry is asked only when the
 * kept list is out of date.
 */
export class CachedReleases implements ReleaseFeed {
  readonly #feed: ReleaseFeed;
  readonly #now: () => number;
  #kept: Kept | null = null;

  /** Keep the feed's answers; `now` is the clock in milliseconds (Date.now by default). */
  constructor(feed: ReleaseFeed, now: () => number = Date.now) {
    this.#feed = feed;
    this.#now = now;
  }

  /** The kept list or failure while it is fresh, else the feed asked again. */
  versions(): Promise<readonly string[]> {
    const now = this.#now();
    if (this.#kept !== null && now < this.#kept.until) return this.#kept.answer;
    const answer = this.#feed.versions();
    this.#kept = { answer, until: now + KEPT.failed };
    void answer.then(
      () => {
        this.#kept = { answer, until: now + KEPT.read };
      },
      (error: unknown) => ({ keptFor: KEPT.failed, error }),
    );
    return answer;
  }
}
