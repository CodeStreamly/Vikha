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
 *
 * When a release came out is its image's `created` (the OCI image config, image-spec config.md): the tag's manifest
 * (`GET /v2/<name>/manifests/<tag>`, an image index for a multi-platform release, so a platform's manifest is asked
 * next), its `config` descriptor, then that blob (`GET /v2/<name>/blobs/<digest>`, which may redirect to storage).
 */
import { z } from 'zod';
import type { BuildFeed, ReleaseFeed } from '../application/ports.ts';
import type { Build } from '../domain/channels.ts';
import { fetchSend, type HttpAnswer, type Send } from './http.ts';
import { buildIn, IMAGE_CONFIG, type ImageConfig } from './imageBuilds.ts';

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

/** The manifests a tag may name: an index (or a manifest list) of platforms' images, or one image. */
const MANIFEST_TYPES = [
  'application/vnd.oci.image.index.v1+json',
  'application/vnd.docker.distribution.manifest.list.v2+json',
  'application/vnd.oci.image.manifest.v1+json',
  'application/vnd.docker.distribution.manifest.v2+json',
].join(', ');

/** An index's entry: one platform's image (an attestation says `os` unknown). */
const PLATFORM_IMAGE = z.object({ digest: z.string(), platform: z.object({ os: z.string() }).optional() });

/** A manifest: an index's platforms' images, or an image's config. */
const MANIFEST = z.object({
  manifests: z.array(PLATFORM_IMAGE).optional(),
  config: z.object({ digest: z.string() }).optional(),
});

/** The first platform's image of an index: an attestation (`os` unknown) or an entry with no platform is none. */
function firstImage(manifests: z.infer<typeof MANIFEST>['manifests']): string | null {
  const image = manifests?.find((entry) => entry.platform !== undefined && entry.platform.os !== 'unknown');
  return image?.digest ?? null;
}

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
export class RegistryReleases implements ReleaseFeed, BuildFeed {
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

  /** The registry holds nothing back: asked now is asked as ever. */
  checkNow(): Promise<readonly string[]> {
    return this.versions();
  }

  /**
   * When the release's image was created (RFC 3339, as the image says it); null when it does not say.
   *
   * @remarks
   * Rejects with a readable reason when the registry cannot be read.
   */
  async createdAt(version: string): Promise<string | null> {
    return (await this.#config(version, await this.#token())).created ?? null;
  }

  /**
   * The build a tag names, as its image's config says it; null when the tag is not published or its image says none.
   *
   * @remarks
   * Rejects with a readable reason when the registry cannot be read.
   */
  async build(tag: string): Promise<Build | null> {
    if (!(await this.versions()).includes(tag)) return null;
    return buildIn(await this.#config(tag, await this.#token()));
  }

  /** The config of the tag's image: its first platform's for a multi-platform one; empty when it names none. */
  async #config(tag: string, token: string): Promise<ImageConfig> {
    const top = await this.#manifest(tag, token);
    const digest = firstImage(top.manifests);
    const image = digest === null ? top : await this.#manifest(digest, token);
    if (image.config === undefined) return {};
    const blob = new URL(`/v2/${this.#image.repository}/blobs/${image.config.digest}`, this.#image.registry);
    const config = await this.#get(blob.toString(), token);
    return IMAGE_CONFIG.parse(JSON.parse(config.text));
  }

  /** The manifest a tag or a digest names. */
  async #manifest(reference: string, token: string): Promise<z.infer<typeof MANIFEST>> {
    const url = new URL(`/v2/${this.#image.repository}/manifests/${reference}`, this.#image.registry);
    const answer = await this.#get(url.toString(), token, MANIFEST_TYPES);
    return MANIFEST.parse(JSON.parse(answer.text));
  }

  /** An anonymous token to pull (and so list) the image. */
  async #token(): Promise<string> {
    const host = new URL(this.#image.registry).host;
    const params = new URLSearchParams({ scope: `repository:${this.#image.repository}:pull`, service: host });
    const answer = await this.#get(`${this.#image.registry}/token?${params.toString()}`, null);
    return TOKEN.parse(JSON.parse(answer.text)).token;
  }

  /** A GET with the token, accepting JSON or these types; rejects with a readable reason when it is not answered 200. */
  async #get(url: string, token: string | null, accept = 'application/json'): Promise<HttpAnswer> {
    const name = `${new URL(this.#image.registry).host}/${this.#image.repository}`;
    const headers = { Accept: accept, ...(token === null ? {} : { Authorization: `Bearer ${token}` }) };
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

/** Where a commit is on GitHub, an edge build's notes; the short commit is appended. */
export const COMMITS = 'https://github.com/codestreamly/vikha/commit/';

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
    if (this.#kept !== null && this.#now() < this.#kept.until) return this.#kept.answer;
    return this.#keep(this.#feed.versions());
  }

  /** The feed asked now, past the kept answer, which this one replaces. */
  checkNow(): Promise<readonly string[]> {
    return this.#keep(this.#feed.checkNow());
  }

  #keep(answer: Promise<readonly string[]>): Promise<readonly string[]> {
    const now = this.#now();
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
