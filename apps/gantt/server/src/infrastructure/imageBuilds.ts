// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A build as its image's config says it, and the builds asked of the registry at most once a minute.
 *
 * @remarks
 * The image config (OCI image-spec, config.md) holds `created`, and under `config` the image's `Env` (`NAME=value`
 * lines) and `Labels`. `apps/gantt/Dockerfile` writes the build into both: the label
 * `org.opencontainers.image.version` as `<product version>+<short commit>`, and `VIKHA_BUILT_AT` into the
 * environment, the moment the build started (ISO 8601).
 */
import { isVersion } from '@vikha/domain';
import { z } from 'zod';
import type { BuildFeed } from '../application/ports.ts';
import type { Build } from '../domain/channels.ts';

/** An image's config, as far as Vikha reads it. */
export const IMAGE_CONFIG = z.object({
  created: z.string().optional(),
  config: z
    .object({
      Env: z.array(z.string()).nullable().optional(),
      Labels: z.record(z.string(), z.string()).nullable().optional(),
    })
    .optional(),
});

/** An image's config, read. */
export type ImageConfig = z.infer<typeof IMAGE_CONFIG>;

/** The label that carries `<product version>+<short commit>`. */
const VERSION_LABEL = 'org.opencontainers.image.version';

/** The environment's variable that carries when the build started. */
const BUILT_AT = 'VIKHA_BUILT_AT';

/** A variable of the image's environment; empty when it sets none. */
function envOf(config: ImageConfig, name: string): string {
  const line = config.config?.Env?.find((entry) => entry.startsWith(`${name}=`));
  return line?.slice(name.length + 1) ?? '';
}

/** The build an image's config says; null when it says no product version, commit or moment. */
export function buildIn(config: ImageConfig): Build | null {
  const label = config.config?.Labels?.[VERSION_LABEL];
  if (label === undefined) return null;
  const plus = label.indexOf('+');
  const [version, build] = [label.slice(0, plus), label.slice(plus + 1)];
  const builtAt = envOf(config, BUILT_AT);
  return isVersion(version) && build !== '' && builtAt !== '' ? { version, build, builtAt } : null;
}

/** How long an answer is kept: a minute, so `edge` moving on reaches Settings soon. */
export const BUILD_KEPT_MS = 60_000;

/** An answer asked, and until when it is kept. */
interface Kept {
  readonly answer: Promise<Build | null>;
  readonly until: number;
}

/**
 * The builds, asked of the registry at most once a minute per tag.
 *
 * @remarks
 * Kept on purpose: Settings asks for the status every few seconds while an update runs.
 */
export class CachedBuilds implements BuildFeed {
  readonly #feed: BuildFeed;
  readonly #now: () => number;
  readonly #kept = new Map<string, Kept>();

  /** Keep the feed's answers; `now` is the clock in milliseconds (Date.now by default). */
  constructor(feed: BuildFeed, now: () => number = Date.now) {
    this.#feed = feed;
    this.#now = now;
  }

  /** The kept answer or failure while it is fresh, else the feed asked again. */
  build(tag: string): Promise<Build | null> {
    return this.#fresh(tag) ?? this.#asked(tag);
  }

  /** The answer kept for the tag while it is fresh; none when it is stale or was never asked. */
  #fresh(tag: string): Promise<Build | null> | undefined {
    const kept = this.#kept.get(tag);
    return kept !== undefined && this.#now() < kept.until ? kept.answer : undefined;
  }

  /** The feed asked for the tag, its answer kept a minute. */
  #asked(tag: string): Promise<Build | null> {
    const answer = this.#feed.build(tag);
    this.#kept.set(tag, { answer, until: this.#now() + BUILD_KEPT_MS });
    return answer;
  }
}
